interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  TMDB_READ_ACCESS_TOKEN?: string;
}

interface DailyPublicationResult {
  outcome: "published" | "already_published" | "no_scheduled_challenge" | "not_due" | "catalog_not_ready" | "publication_conflict";
  localDate: string;
  challengeId?: string;
  movieTitle?: string;
  requirements?: { aliases: number; approvedImages: number; approvedClues: number; approvedFacts: number };
  message: string;
}

interface ChallengeRow {
  id: string;
  local_date: string;
  timezone: string;
  movie_id: string;
}

interface ParticipationRow {
  id: string;
  challenge_id: string;
  attempts_used: number;
  score: number;
  score_eligible: number;
  status: "in_progress" | "won" | "lost";
  movie_id: string;
  challenge_status: "active" | "archived" | "scheduled" | "draft" | "cancelled";
  local_date: string;
}

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

const MAX_ATTEMPTS = 5;
const POINTS_BY_ATTEMPT = [100, 80, 60, 40, 20] as const;
const GUEST_COOKIE = "mc_guest";
const CHALLENGE_TIMEZONE = "America/Sao_Paulo";

function getLocalDate(date = new Date(), timezone = CHALLENGE_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, {
    status,
    headers: { ...jsonHeaders, ...headers },
  });
}

function normalizeAnswer(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]/g, "");
}

function getGuestId(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)mc_guest=([a-f0-9-]{36})(?:;|$)/i);
  return match?.[1] ?? null;
}

function guestCookie(id: string, request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${GUEST_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`;
}

async function getActiveChallenge(db: D1Database): Promise<ChallengeRow | null> {
  // Keep the previous challenge available after midnight until the next
  // challenge is activated at 08:00 São Paulo time. The publication routine
  // archives the previous row and activates today's row atomically when due.
  // This prevents a gap between 00:00 and the scheduled daily publication.
  const localDate = getLocalDate();
  return db
    .prepare(
      `SELECT c.id, c.local_date, c.timezone, c.movie_id
       FROM challenges c
       WHERE c.status = 'active'
         AND c.local_date <= ?
         AND c.timezone = ?
       ORDER BY c.local_date DESC
       LIMIT 1`,
    )
    .bind(localDate, CHALLENGE_TIMEZONE)
    .first<ChallengeRow>();
}

async function selectDailyMovie(db: D1Database, localDate: string): Promise<{ id: string; display_title: string } | null> {
  const readyMovieSql = `
    SELECT m.id, m.display_title
    FROM movies m
    WHERE m.validation_status = 'approved'
      AND (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) >= 1
      AND (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') >= 5
      AND (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') >= 5
      AND (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') >= 1`;

  // Priority 1: never-published films. A scheduled row for today's date is only
  // a placeholder and must not count as a publication or reserve its movie.
  // Scheduled challenges on other dates remain reserved to prevent duplicates.
  const fresh = await db.prepare(`${readyMovieSql}
    AND NOT EXISTS (
      SELECT 1 FROM challenges published
      WHERE published.movie_id = m.id AND published.status IN ('active', 'archived')
    )
    AND NOT EXISTS (
      SELECT 1 FROM challenges reserved
      WHERE reserved.movie_id = m.id AND reserved.status = 'scheduled'
        AND reserved.local_date <> ?
    )
    ORDER BY m.created_at ASC, m.id ASC
    LIMIT 1`)
    .bind(localDate)
    .first<{ id: string; display_title: string }>();
  if (fresh) return fresh;

  // Priority 2: only after every eligible film has been published, reuse the
  // least-recently-published film. This creates a fair rotation without repeats
  // while there are still never-published approved films in the catalog.
  return db.prepare(`${readyMovieSql}
    AND NOT EXISTS (
      SELECT 1 FROM challenges reserved
      WHERE reserved.movie_id = m.id AND reserved.status = 'scheduled'
        AND reserved.local_date <> ?
    )
    AND EXISTS (
      SELECT 1 FROM challenges published
      WHERE published.movie_id = m.id AND published.status IN ('active', 'archived')
    )
    ORDER BY COALESCE(
      (SELECT MAX(published.local_date) FROM challenges published
       WHERE published.movie_id = m.id AND published.status IN ('active', 'archived')),
      '0000-00-00'
    ) ASC, m.created_at ASC, m.id ASC
    LIMIT 1`)
    .bind(localDate)
    .first<{ id: string; display_title: string }>();
}

async function publishDailyChallenge(db: D1Database, now = new Date()): Promise<DailyPublicationResult> {
  const localDate = getLocalDate(now);
  const nowIso = now.toISOString();
  const scheduledForUtc = new Date(`${localDate}T11:00:00.000Z`).toISOString();

  const activeToday = await db.prepare(
    `SELECT c.id, m.display_title AS movie_title
     FROM challenges c JOIN movies m ON m.id = c.movie_id
     WHERE c.status = 'active' AND c.local_date = ? AND c.timezone = ?
     LIMIT 1`,
  ).bind(localDate, CHALLENGE_TIMEZONE)
    .first<{ id: string; movie_title: string }>();

  if (activeToday) {
    return {
      outcome: "already_published",
      localDate,
      challengeId: activeToday.id,
      movieTitle: activeToday.movie_title,
      message: "Today's challenge is already published. No changes were made.",
    };
  }

  // Do not create or lock a daily movie before 08:00 São Paulo time. Previously,
  // a manual pre-08:00 call could create a scheduled row too early, freezing a
  // movie before the final catalog approvals for that morning.
  if (nowIso < scheduledForUtc) {
    return {
      outcome: "not_due",
      localDate,
      message: "Daily publication is scheduled for 08:00 America/Sao_Paulo. No movie was selected or reserved yet.",
    };
  }

  const movie = await selectDailyMovie(db, localDate);
  if (!movie) {
    return {
      outcome: "catalog_not_ready",
      localDate,
      message: "No approved movie with complete aliases, five approved images, five approved clues and an approved fact is available. Nothing was published.",
    };
  }

  // Reuse a same-day scheduled row if an older version of the routine created
  // one before 08:00. Its movie is replaceable until publication time.
  let scheduled = await db.prepare(
    `SELECT c.id
     FROM challenges c
     WHERE c.local_date = ? AND c.timezone = ? AND c.status = 'scheduled'
     LIMIT 1`,
  ).bind(localDate, CHALLENGE_TIMEZONE).first<{ id: string }>();

  if (scheduled) {
    await db.prepare(
      `UPDATE challenges
       SET movie_id = ?, scheduled_for_utc = ?
       WHERE id = ? AND status = 'scheduled' AND local_date = ? AND timezone = ?
         AND NOT EXISTS (
           SELECT 1 FROM challenges current
           WHERE current.status = 'active' AND current.local_date = ? AND current.timezone = ?
         )`,
    ).bind(movie.id, scheduledForUtc, scheduled.id, localDate, CHALLENGE_TIMEZONE, localDate, CHALLENGE_TIMEZONE).run();
  } else {
    await db.prepare(
      `INSERT OR IGNORE INTO challenges
        (id, movie_id, scheduled_for_utc, local_date, timezone, status)
       SELECT ?, m.id, ?, ?, ?, 'scheduled'
       FROM movies m
       WHERE m.id = ? AND m.validation_status = 'approved'
         AND (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) >= 1
         AND (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') >= 5
         AND (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') >= 5
         AND (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') >= 1
         AND NOT EXISTS (SELECT 1 FROM challenges c WHERE c.local_date = ? AND c.timezone = ?)`,
    ).bind(crypto.randomUUID(), scheduledForUtc, localDate, CHALLENGE_TIMEZONE, movie.id, localDate, CHALLENGE_TIMEZONE).run();
  }

  scheduled = await db.prepare(
    `SELECT c.id
     FROM challenges c
     WHERE c.local_date = ? AND c.timezone = ? AND c.status = 'scheduled'
     LIMIT 1`,
  ).bind(localDate, CHALLENGE_TIMEZONE).first<{ id: string }>();

  if (!scheduled) {
    return {
      outcome: "publication_conflict",
      localDate,
      message: "A daily challenge could not be prepared due to a concurrent database change. The job can safely retry.",
    };
  }

  const challenge = await db.prepare(
    `SELECT c.id, c.movie_id, c.scheduled_for_utc, m.display_title AS movie_title,
       m.validation_status AS movie_status,
       (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) AS aliases,
       (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') AS approved_images,
       (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') AS approved_clues,
       (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') AS approved_facts
     FROM challenges c JOIN movies m ON m.id = c.movie_id
     WHERE c.id = ? AND c.status = 'scheduled'`,
  ).bind(scheduled.id)
    .first<{ id: string; movie_id: string; scheduled_for_utc: string; movie_title: string; movie_status: string; aliases: number; approved_images: number; approved_clues: number; approved_facts: number }>();

  if (!challenge) {
    return {
      outcome: "publication_conflict",
      localDate,
      challengeId: scheduled.id,
      message: "The scheduled challenge changed before publication. The job can safely retry.",
    };
  }

  const requirements = {
    aliases: challenge.aliases,
    approvedImages: challenge.approved_images,
    approvedClues: challenge.approved_clues,
    approvedFacts: challenge.approved_facts,
  };
  if (challenge.scheduled_for_utc > nowIso || challenge.movie_status !== "approved" || requirements.aliases < 1 || requirements.approvedImages < 5 || requirements.approvedClues < 5 || requirements.approvedFacts < 1) {
    return {
      outcome: challenge.scheduled_for_utc > nowIso ? "not_due" : "catalog_not_ready",
      localDate,
      challengeId: challenge.id,
      movieTitle: challenge.movie_title,
      requirements,
      message: "The selected movie is not yet eligible for publication. The previous active challenge was preserved.",
    };
  }

  // Archive the previous challenge and activate today's selected film atomically.
  const archivePrevious = db.prepare(
    `UPDATE challenges SET status = 'archived'
     WHERE status = 'active' AND (local_date <> ? OR timezone <> ?)
       AND EXISTS (
         SELECT 1 FROM challenges target JOIN movies m ON m.id = target.movie_id
         WHERE target.id = ? AND target.status = 'scheduled'
           AND target.local_date = ? AND target.timezone = ?
           AND target.scheduled_for_utc <= ? AND m.validation_status = 'approved'
           AND (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) >= 1
           AND (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') >= 5
           AND (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') >= 5
           AND (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') >= 1
       )`,
  ).bind(localDate, CHALLENGE_TIMEZONE, challenge.id, localDate, CHALLENGE_TIMEZONE, nowIso);

  const activateChallenge = db.prepare(
    `UPDATE challenges SET status = 'active', published_at = ?
     WHERE id = ? AND status = 'scheduled' AND local_date = ?
       AND timezone = ? AND scheduled_for_utc <= ?
       AND EXISTS (
         SELECT 1 FROM movies m WHERE m.id = challenges.movie_id AND m.validation_status = 'approved'
           AND (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) >= 1
           AND (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') >= 5
           AND (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') >= 5
           AND (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') >= 1
       )
       AND NOT EXISTS (
         SELECT 1 FROM challenges current
         WHERE current.status = 'active' AND current.local_date = ? AND current.timezone = ?
       )`,
  ).bind(nowIso, challenge.id, localDate, CHALLENGE_TIMEZONE, nowIso, localDate, CHALLENGE_TIMEZONE);

  const results = await db.batch([archivePrevious, activateChallenge]);
  const activated = results[1]?.meta?.changes ?? 0;
  if (activated !== 1) {
    const activeAfterAttempt = await db.prepare(
      `SELECT c.id, (SELECT m.display_title FROM movies m WHERE m.id = c.movie_id) AS movie_title
       FROM challenges c WHERE c.status = 'active' AND c.local_date = ? AND c.timezone = ? LIMIT 1`,
    ).bind(localDate, CHALLENGE_TIMEZONE).first<{ id: string; movie_title: string }>();
    if (activeAfterAttempt) {
      return {
        outcome: "already_published",
        localDate,
        challengeId: activeAfterAttempt.id,
        movieTitle: activeAfterAttempt.movie_title,
        message: "Another publication attempt already activated today's challenge. No duplicate was created.",
      };
    }
    return {
      outcome: "publication_conflict",
      localDate,
      challengeId: challenge.id,
      message: "The challenge could not be activated. The previous active challenge was preserved if the scheduled data changed during publication.",
    };
  }

  try {
    await db.prepare(
      `INSERT INTO catalog_audit_log (id, movie_id, action, actor, details_json)
       VALUES (?, ?, 'challenge.daily_published', 'cron', ?)`,
    ).bind(crypto.randomUUID(), challenge.movie_id, JSON.stringify({ challengeId: challenge.id, localDate, timezone: CHALLENGE_TIMEZONE, publishedAt: nowIso })).run();
  } catch (error) {
    console.error("Daily challenge published, but audit logging failed:", error);
  }

  return {
    outcome: "published",
    localDate,
    challengeId: challenge.id,
    movieTitle: challenge.movie_title,
    requirements,
    message: "Daily challenge published successfully.",
  };
}

async function handleAdminReplaceTodayChallenge(request: Request, db: D1Database): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const displayTitle = stringField(body.displayTitle, 200);
  if (!displayTitle) return json({ error: "displayTitle is required." }, 400);

  const localDate = getLocalDate();
  const active = await db.prepare(
    `SELECT c.id, c.movie_id, m.display_title AS current_title
     FROM challenges c JOIN movies m ON m.id = c.movie_id
     WHERE c.status = 'active' AND c.local_date = ? AND c.timezone = ?
     LIMIT 1`,
  ).bind(localDate, CHALLENGE_TIMEZONE)
    .first<{ id: string; movie_id: string; current_title: string }>();
  if (!active) return json({ error: "There is no active challenge for today." }, 404);

  const target = await db.prepare(
    `SELECT m.id, m.display_title, m.validation_status,
       (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) AS aliases,
       (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') AS approved_images,
       (SELECT COUNT(*) FROM movie_clues cl WHERE cl.movie_id = m.id AND cl.validation_status = 'approved') AS approved_clues,
       (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') AS approved_facts
     FROM movies m WHERE m.display_title = ? COLLATE NOCASE LIMIT 1`,
  ).bind(displayTitle)
    .first<{ id: string; display_title: string; validation_status: string; aliases: number; approved_images: number; approved_clues: number; approved_facts: number }>();
  if (!target) return json({ error: `Movie '${displayTitle}' was not found.` }, 404);
  if (target.validation_status !== "approved" || target.aliases < 1 || target.approved_images < 5 || target.approved_clues < 5 || target.approved_facts < 1) {
    return json({
      error: "The selected movie is not fully approved for publication.",
      requirements: { aliases: target.aliases, approvedImages: target.approved_images, approvedClues: target.approved_clues, approvedFacts: target.approved_facts },
    }, 409);
  }
  if (target.id === active.movie_id) {
    return json({ id: active.id, movieTitle: target.display_title, replaced: false, message: "This movie is already today's active challenge." });
  }

  const alreadyPublished = await db.prepare(
    `SELECT id FROM challenges
     WHERE movie_id = ? AND status IN ('active', 'archived') AND id <> ?
     LIMIT 1`,
  ).bind(target.id, active.id).first<{ id: string }>();
  if (alreadyPublished) {
    return json({ error: "This movie has already been published. The no-repeat rotation was preserved." }, 409);
  }

  const sameDateConflict = await db.prepare(
    `SELECT id FROM challenges WHERE movie_id = ? AND local_date = ? AND id <> ? LIMIT 1`,
  ).bind(target.id, localDate, active.id).first<{ id: string }>();
  if (sameDateConflict) return json({ error: "This movie already has a challenge record for today." }, 409);

  const participationCount = await db.prepare(
    "SELECT COUNT(*) AS count FROM challenge_participations WHERE challenge_id = ?",
  ).bind(active.id).first<{ count: number }>();
  const existingParticipations = participationCount?.count ?? 0;
  const confirmNoRealPlayers = body.confirmNoRealPlayers === true;
  if (existingParticipations > 0 && !confirmNoRealPlayers) {
    return json({
      error: "This challenge has participations. To replace it, explicitly confirm that they are test records and can be reset.",
      participationCount: existingParticipations,
      requiresConfirmation: true,
    }, 409);
  }

  const nowIso = new Date().toISOString();
  // When the administrator explicitly confirms that today's participations are
  // only tests, remove their guesses and participation rows before changing the
  // movie. This keeps the challenge's data internally consistent.
  const statements = [];
  if (existingParticipations > 0) {
    statements.push(
      db.prepare(`DELETE FROM challenge_guesses
        WHERE participation_id IN (
          SELECT id FROM challenge_participations WHERE challenge_id = ?
        )`).bind(active.id),
      db.prepare("DELETE FROM challenge_participations WHERE challenge_id = ?").bind(active.id),
    );
  }
  statements.push(
    db.prepare(
      `UPDATE challenges SET movie_id = ?, published_at = ?
       WHERE id = ? AND status = 'active' AND local_date = ? AND timezone = ?`,
    ).bind(target.id, nowIso, active.id, localDate, CHALLENGE_TIMEZONE),
  );
  const updateResults = await db.batch(statements);
  const update = updateResults[updateResults.length - 1];
  if ((update?.meta?.changes ?? 0) !== 1) {
    return json({ error: "The challenge changed during correction. No replacement was made." }, 409);
  }

  await db.prepare(
    `INSERT INTO catalog_audit_log (id, movie_id, action, actor, details_json)
     VALUES (?, ?, 'challenge.daily_corrected', 'admin', ?)`,
  ).bind(crypto.randomUUID(), target.id, JSON.stringify({
    challengeId: active.id,
    localDate,
    previousMovieId: active.movie_id,
    previousMovieTitle: active.current_title,
    newMovieTitle: target.display_title,
    correctedAt: nowIso,
    resetTestParticipations: existingParticipations,
  })).run();

  return json({
    id: active.id,
    localDate,
    previousMovieTitle: active.current_title,
    movieTitle: target.display_title,
    replaced: true,
    resetParticipations: existingParticipations,
    message: "Today's challenge was corrected successfully. Confirmed test participations and their guesses were reset.",
  });
}

async function getUnlockedContent(
  db: D1Database,
  movieId: string,
  unlockedCount: number,
) {
  const [images, clues] = await Promise.all([
    db
      .prepare(
        `SELECT position, image_reference AS image
         FROM movie_images
         WHERE movie_id = ? AND validation_status = 'approved' AND position <= ?
         ORDER BY position`,
      )
      .bind(movieId, unlockedCount)
      .all<{ position: number; image: string }>(),
    db
      .prepare(
        `SELECT position, clue_text AS text
         FROM movie_clues
         WHERE movie_id = ? AND validation_status = 'approved' AND position <= ?
         ORDER BY position`,
      )
      .bind(movieId, unlockedCount)
      .all<{ position: number; text: string }>(),
  ]);

  return { images: images.results, clues: clues.results };
}

async function getParticipation(
  db: D1Database,
  challengeId: string,
  guestId: string,
): Promise<ParticipationRow | null> {
  return db
    .prepare(
      `SELECT p.id, p.challenge_id, p.attempts_used, p.score, p.score_eligible,
              p.status, c.movie_id, c.status AS challenge_status, c.local_date
       FROM challenge_participations p
       JOIN challenges c ON c.id = p.challenge_id
       WHERE p.challenge_id = ? AND p.guest_session_id = ?
       LIMIT 1`,
    )
    .bind(challengeId, guestId)
    .first<ParticipationRow>();
}

/**
 * Resolve the official TMDB poster only after a participation is finished.
 * Missing TMDB metadata must never prevent the game or its result from loading.
 */
async function getMoviePosterUrl(
  db: D1Database,
  movieId: string,
  tmdbToken?: string,
): Promise<string | null> {
  if (!tmdbToken) return null;

  try {
    const movie = await db.prepare("SELECT tmdb_id FROM movies WHERE id = ?")
      .bind(movieId)
      .first<{ tmdb_id: number | null }>();
    if (!movie?.tmdb_id || !Number.isSafeInteger(movie.tmdb_id)) return null;

    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${movie.tmdb_id}?language=pt-BR`,
      {
        headers: {
          Authorization: `Bearer ${tmdbToken}`,
          Accept: "application/json",
        },
      },
    );
    if (!response.ok) {
      console.warn("TMDB poster lookup failed with status:", response.status);
      return null;
    }

    const payload = await response.json() as { poster_path?: string | null };
    const posterPath = payload.poster_path;
    if (typeof posterPath !== "string" || !posterPath.startsWith("/")) return null;

    return `https://image.tmdb.org/t/p/w500${posterPath}`;
  } catch (error) {
    console.warn("TMDB poster lookup failed:", error);
    return null;
  }
}

async function participationPayload(
  db: D1Database,
  participation: ParticipationRow,
  tmdbToken?: string,
) {
  // Once the player wins, reveal all approved images and clues so they can
  // browse the complete challenge. Otherwise, each wrong guess unlocks one item.
  const unlockedCount = participation.status === "won"
    ? MAX_ATTEMPTS
    : Math.min(MAX_ATTEMPTS, participation.attempts_used + 1);
  const [content, guesses] = await Promise.all([
    getUnlockedContent(db, participation.movie_id, unlockedCount),
    db.prepare(
      `SELECT guess_text, is_correct, attempt_number
       FROM challenge_guesses
       WHERE participation_id = ?
       ORDER BY attempt_number`,
    ).bind(participation.id).all<{ guess_text: string; is_correct: number; attempt_number: number }>(),
  ]);
  const payload: Record<string, unknown> = {
    participationId: participation.id,
    challengeDate: participation.local_date,
    attemptsUsed: participation.attempts_used,
    attemptsRemaining: MAX_ATTEMPTS - participation.attempts_used,
    score: participation.score,
    scoreEligible: participation.challenge_status === "active",
    status: participation.status,
    unlockedCount,
    guesses: guesses.results,
    ...content,
  };

  // The answer and fact are only included after the server has finalized the game.
  if (participation.status !== "in_progress") {
    const [movie, fact, posterUrl] = await Promise.all([
      db.prepare("SELECT display_title FROM movies WHERE id = ?")
        .bind(participation.movie_id).first<{ display_title: string }>(),
      db.prepare(
        `SELECT fact_text AS text FROM movie_facts
         WHERE movie_id = ? AND validation_status = 'approved'
         ORDER BY created_at LIMIT 1`,
      ).bind(participation.movie_id).first<{ text: string }>(),
      getMoviePosterUrl(db, participation.movie_id, tmdbToken),
    ]);
    payload.answer = movie?.display_title ?? "";
    payload.fact = fact?.text ?? null;
    payload.posterUrl = posterUrl;
  }

  return payload;
}

async function handleChallengeHistory(url: URL, db: D1Database): Promise<Response> {
  const currentDate = getLocalDate();
  const requestedCursor = url.searchParams.get("before");
  const beforeDate = requestedCursor && /^\d{4}-\d{2}-\d{2}$/.test(requestedCursor)
    ? requestedCursor
    : currentDate;

  // Fetch one extra row to indicate whether another page is available.
  const rows = await db.prepare(
    `SELECT id, local_date AS localDate
     FROM challenges
     WHERE status = 'archived'
       AND timezone = ?
       AND local_date < ?
       AND local_date < ?
     ORDER BY local_date DESC
     LIMIT 21`,
  ).bind(CHALLENGE_TIMEZONE, currentDate, beforeDate)
    .all<{ id: string; localDate: string }>();

  const hasMore = rows.results.length > 20;
  const challenges = rows.results.slice(0, 20);
  return json({
    currentDate,
    challenges,
    hasMore,
    nextCursor: hasMore ? challenges[challenges.length - 1]?.localDate ?? null : null,
  });
}

async function getArchivedChallenge(db: D1Database, challengeId: string): Promise<ChallengeRow | null> {
  return db.prepare(
    `SELECT id, local_date, timezone, movie_id
     FROM challenges
     WHERE id = ? AND status = 'archived' AND local_date < ? AND timezone = ?
     LIMIT 1`,
  ).bind(challengeId, getLocalDate(), CHALLENGE_TIMEZONE).first<ChallengeRow>();
}

async function handleHistoricalParticipation(
  request: Request,
  db: D1Database,
  challengeId: string,
  tmdbToken?: string,
): Promise<Response> {
  const challenge = await getArchivedChallenge(db, challengeId);
  if (!challenge) return json({ error: "Este desafio anterior não está disponível.", code: "HISTORICAL_CHALLENGE_NOT_FOUND" }, 404);

  let guestId = getGuestId(request);
  let setCookie: string | undefined;

  if (guestId) {
    const existingSession = await db.prepare(
      "SELECT id FROM guest_sessions WHERE id = ? AND (expires_at IS NULL OR expires_at > ?)",
    ).bind(guestId, new Date().toISOString()).first<{ id: string }>();
    if (!existingSession) guestId = null;
  }

  if (!guestId) {
    guestId = crypto.randomUUID();
    await db.prepare("INSERT INTO guest_sessions (id) VALUES (?)").bind(guestId).run();
    setCookie = guestCookie(guestId, request);
  } else {
    await db.prepare("UPDATE guest_sessions SET last_seen_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), guestId).run();
  }

  let participation = await getParticipation(db, challenge.id, guestId);
  if (!participation) {
    await db.prepare(
      `INSERT INTO challenge_participations
        (id, challenge_id, guest_session_id, attempts_used, score, score_eligible, status)
       VALUES (?, ?, ?, 0, 0, 0, 'in_progress')`,
    ).bind(crypto.randomUUID(), challenge.id, guestId).run();
    participation = await getParticipation(db, challenge.id, guestId);
  }

  if (!participation) return json({ error: "Não foi possível iniciar este desafio anterior." }, 500);
  return json(await participationPayload(db, participation, tmdbToken), 200,
    setCookie ? { "set-cookie": setCookie } : undefined);
}

async function handleGetHistoricalParticipation(
  request: Request,
  db: D1Database,
  challengeId: string,
  tmdbToken?: string,
): Promise<Response> {
  const challenge = await getArchivedChallenge(db, challengeId);
  const guestId = getGuestId(request);
  if (!challenge || !guestId) {
    return json({ error: "Participação deste desafio não encontrada.", code: "PARTICIPATION_NOT_FOUND" }, 404);
  }
  const participation = await getParticipation(db, challenge.id, guestId);
  if (!participation) return json({ error: "Participação deste desafio não encontrada.", code: "PARTICIPATION_NOT_FOUND" }, 404);
  return json(await participationPayload(db, participation, tmdbToken));
}

async function handleCurrentChallenge(db: D1Database): Promise<Response> {
  const challenge = await getActiveChallenge(db);
  if (!challenge) {
    return json(
      { error: "No challenge is available right now.", code: "NO_ACTIVE_CHALLENGE" },
      404,
    );
  }

  const content = await getUnlockedContent(db, challenge.movie_id, 1);
  return json({
    id: challenge.id,
    date: challenge.local_date,
    timezone: challenge.timezone,
    attempts: MAX_ATTEMPTS,
    pointsByAttempt: POINTS_BY_ATTEMPT,
    unlockedCount: 1,
    images: content.images,
    clues: content.clues,
  });
}

async function handleStartParticipation(request: Request, db: D1Database, tmdbToken?: string): Promise<Response> {
  const challenge = await getActiveChallenge(db);
  if (!challenge) {
    return json(
      { error: "No challenge is available right now.", code: "NO_ACTIVE_CHALLENGE" },
      404,
    );
  }

  let guestId = getGuestId(request);
  let setCookie: string | undefined;

  if (guestId) {
    const existingSession = await db
      .prepare("SELECT id FROM guest_sessions WHERE id = ? AND (expires_at IS NULL OR expires_at > ?)")
      .bind(guestId, new Date().toISOString())
      .first<{ id: string }>();
    if (!existingSession) guestId = null;
  }

  if (!guestId) {
    guestId = crypto.randomUUID();
    await db
      .prepare("INSERT INTO guest_sessions (id) VALUES (?)")
      .bind(guestId)
      .run();
    setCookie = guestCookie(guestId, request);
  } else {
    await db
      .prepare("UPDATE guest_sessions SET last_seen_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), guestId)
      .run();
  }

  let participation = await getParticipation(db, challenge.id, guestId);
  if (!participation) {
    const participationId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO challenge_participations
          (id, challenge_id, guest_session_id, attempts_used, score, status)
         VALUES (?, ?, ?, 0, 0, 'in_progress')`,
      )
      .bind(participationId, challenge.id, guestId)
      .run();
    participation = await getParticipation(db, challenge.id, guestId);
  }

  if (!participation) return json({ error: "Could not start participation." }, 500);
  return json(
    await participationPayload(db, participation, tmdbToken),
    200,
    setCookie ? { "set-cookie": setCookie } : undefined,
  );
}

async function handleGetParticipation(request: Request, db: D1Database, tmdbToken?: string): Promise<Response> {
  const challenge = await getActiveChallenge(db);
  const guestId = getGuestId(request);
  if (!challenge || !guestId) {
    return json({ error: "Participation not found.", code: "PARTICIPATION_NOT_FOUND" }, 404);
  }
  const participation = await getParticipation(db, challenge.id, guestId);
  if (!participation) {
    return json({ error: "Participation not found.", code: "PARTICIPATION_NOT_FOUND" }, 404);
  }
  return json(await participationPayload(db, participation, tmdbToken));
}

async function handleGuess(request: Request, db: D1Database, tmdbToken?: string, historicalChallengeId?: string): Promise<Response> {
  const guestId = getGuestId(request);
  if (!guestId) return json({ error: "Start a participation first." }, 401);

  let body: { guess?: unknown };
  try {
    body = (await request.json()) as { guess?: unknown };
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  if (typeof body.guess !== "string" || !body.guess.trim() || body.guess.length > 100) {
    return json({ error: "Enter a valid movie title." }, 400);
  }
  const isSkippedAttempt = body.guess.trim().toLocaleLowerCase() === "tentativa pulada";

  const challenge = historicalChallengeId
    ? await getArchivedChallenge(db, historicalChallengeId)
    : await getActiveChallenge(db);
  if (!challenge) {
    return historicalChallengeId
      ? json({ error: "Este desafio anterior não está disponível.", code: "HISTORICAL_CHALLENGE_NOT_FOUND" }, 404)
      : json({ error: "No challenge is available right now.", code: "NO_ACTIVE_CHALLENGE" }, 404);
  }
  const canEarnPoints = !historicalChallengeId;
  const participation = await getParticipation(db, challenge.id, guestId);
  if (!participation) return json({ error: "Start a participation first." }, 404);
  if (participation.status !== "in_progress") {
    return json({ error: "This participation is already finished.", code: "PARTICIPATION_FINISHED" }, 409);
  }

  const normalizedGuess = isSkippedAttempt ? "tentativa pulada" : normalizeAnswer(body.guess);
  if (!normalizedGuess) return json({ error: "Enter a valid movie title." }, 400);

  const aliases = await db
    .prepare("SELECT normalized_alias FROM movie_aliases WHERE movie_id = ?")
    .bind(participation.movie_id)
    .all<{ normalized_alias: string }>();
  const isCorrect = !isSkippedAttempt && aliases.results.some((alias) => alias.normalized_alias === normalizedGuess);
  const attemptNumber = participation.attempts_used + 1;
  const nextAttempts = attemptNumber;
  const nextStatus = isCorrect ? "won" : attemptNumber >= MAX_ATTEMPTS ? "lost" : "in_progress";
  const nextScore = canEarnPoints && isCorrect ? POINTS_BY_ATTEMPT[attemptNumber - 1] : 0;
  const now = new Date().toISOString();
  const update = db
    .prepare(
      `UPDATE challenge_participations
       SET attempts_used = ?, score = ?, status = ?,
           score_eligible = CASE WHEN ? = 1 AND ? = 'won' THEN 1 ELSE score_eligible END,
           completed_at = CASE WHEN ? != 'in_progress' THEN ? ELSE completed_at END,
           first_result_at = CASE WHEN ? != 'in_progress' AND first_result_at IS NULL THEN ? ELSE first_result_at END,
           updated_at = ?
       WHERE id = ? AND attempts_used = ? AND status = 'in_progress'
         AND (? = 0 OR EXISTS (
           SELECT 1 FROM challenges c
           WHERE c.id = challenge_participations.challenge_id AND c.status = 'active'
         ))`,
    )
    .bind(
      nextAttempts, nextScore, nextStatus,
      canEarnPoints ? 1 : 0, nextStatus,
      nextStatus, now, nextStatus, now, now,
      participation.id, participation.attempts_used, canEarnPoints ? 1 : 0,
    );
  const insertGuess = db
    .prepare(
      `INSERT INTO challenge_guesses
        (id, participation_id, guess_text, normalized_guess, is_correct, attempt_number)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM challenge_participations
         WHERE id = ? AND attempts_used = ? AND status = ?
       )`,
    )
    .bind(
      crypto.randomUUID(), participation.id, isSkippedAttempt ? "Tentativa pulada" : body.guess.trim(), normalizedGuess,
      isCorrect ? 1 : 0, attemptNumber, participation.id, nextAttempts, nextStatus,
    );

  const results = await db.batch([update, insertGuess]);
  const changed = results[0]?.meta?.changes ?? 0;
  if (changed !== 1) {
    return json({ error: "The attempt could not be registered. Refresh and try again." }, 409);
  }

  const updated = await getParticipation(db, challenge.id, guestId);
  if (!updated) return json({ error: "Participation not found." }, 404);

  const guessHistory = await db
    .prepare(
      `SELECT guess_text, is_correct, attempt_number
       FROM challenge_guesses
       WHERE participation_id = ?
       ORDER BY attempt_number`,
    )
    .bind(updated.id)
    .all<{ guess_text: string; is_correct: number; attempt_number: number }>();

  const response: Record<string, unknown> = {
    correct: isCorrect,
    attemptsUsed: updated.attempts_used,
    attemptsRemaining: MAX_ATTEMPTS - updated.attempts_used,
    score: updated.score,
    status: updated.status,
    scoreEligible: canEarnPoints && updated.challenge_status === "active",
    challengeDate: updated.local_date,
    unlockedCount: updated.status === "won"
      ? MAX_ATTEMPTS
      : Math.min(MAX_ATTEMPTS, updated.attempts_used + 1),
    guesses: guessHistory.results,
  };

  const unlockedContent = await getUnlockedContent(
    db,
    updated.movie_id,
    response.unlockedCount as number,
  );
  response.images = unlockedContent.images;
  response.clues = unlockedContent.clues;

  if (updated.status !== "in_progress") {
    const movie = await db
      .prepare("SELECT display_title FROM movies WHERE id = ?")
      .bind(updated.movie_id)
      .first<{ display_title: string }>();
    const fact = await db
      .prepare(
        `SELECT fact_text AS text FROM movie_facts
         WHERE movie_id = ? AND validation_status = 'approved'
         ORDER BY created_at LIMIT 1`,
      )
      .bind(updated.movie_id)
      .first<{ text: string }>();
    response.answer = movie?.display_title ?? "";
    response.fact = fact?.text ?? null;
    response.posterUrl = await getMoviePosterUrl(db, updated.movie_id, tmdbToken);
  }

  return json(response);
}


function isAuthorizedAdmin(request: Request, env: Env): boolean {
  const configuredToken = env.ADMIN_TOKEN;
  if (!configuredToken || configuredToken.length < 24) return false;
  const authorization = request.headers.get("authorization") ?? "";
  const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!suppliedToken || suppliedToken.length !== configuredToken.length) return false;
  let difference = 0;
  for (let index = 0; index < configuredToken.length; index += 1) {
    difference |= configuredToken.charCodeAt(index) ^ suppliedToken.charCodeAt(index);
  }
  return difference === 0;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function stringField(value: unknown, maxLength = 5000): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= maxLength ? normalized : null;
}

async function writeCatalogAudit(
  db: D1Database,
  movieId: string | null,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  await db.prepare(
    `INSERT INTO catalog_audit_log (id, movie_id, action, details_json)
     VALUES (?, ?, ?, ?)`,
  ).bind(crypto.randomUUID(), movieId, action, JSON.stringify(details)).run();
}

async function handleAdminCatalog(db: D1Database): Promise<Response> {
  const [movies, candidates, approved, drafts, pendingContent] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS count FROM movies").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM catalog_import_candidates WHERE status = 'pending'").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM movies WHERE validation_status = 'approved'").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM movies WHERE validation_status IN ('draft', 'pending')").first<{ count: number }>(),
    db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM movie_images WHERE validation_status = 'pending') +
        (SELECT COUNT(*) FROM movie_clues WHERE validation_status = 'pending') +
        (SELECT COUNT(*) FROM movie_facts WHERE validation_status = 'pending') AS count
    `).first<{ count: number }>(),
  ]);
  return json({
    stats: {
      totalMovies: movies?.count ?? 0,
      approvedMovies: approved?.count ?? 0,
      draftMovies: drafts?.count ?? 0,
      pendingCandidates: candidates?.count ?? 0,
      pendingContentItems: pendingContent?.count ?? 0,
    },
  });
}

async function handleAdminMovieList(url: URL, db: D1Database): Promise<Response> {
  const requestedStatus = url.searchParams.get("status");
  const allowedStatuses = new Set(["draft", "pending", "approved", "rejected", "archived"]);
  if (requestedStatus && !allowedStatuses.has(requestedStatus)) {
    return json({ error: "Invalid movie status." }, 400);
  }
  const where = requestedStatus ? "WHERE m.validation_status = ?" : "";
  const statement = db.prepare(`
    SELECT m.id, m.display_title, m.original_title, m.release_year, m.difficulty,
      m.validation_status, m.popularity_score,
      (SELECT COUNT(*) FROM movie_aliases a WHERE a.movie_id = m.id) AS alias_count,
      (SELECT COUNT(*) FROM movie_images i WHERE i.movie_id = m.id AND i.validation_status = 'approved') AS approved_image_count,
      (SELECT COUNT(*) FROM movie_clues c WHERE c.movie_id = m.id AND c.validation_status = 'approved') AS approved_clue_count,
      (SELECT COUNT(*) FROM movie_facts f WHERE f.movie_id = m.id AND f.validation_status = 'approved') AS approved_fact_count
    FROM movies m ${where}
    ORDER BY m.updated_at DESC LIMIT 100
  `);
  const result = requestedStatus
    ? await statement.bind(requestedStatus).all()
    : await statement.all();
  return json({ movies: result.results });
}

async function handleAdminCreateMovie(request: Request, db: D1Database): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const originalTitle = stringField(body.originalTitle, 200);
  const displayTitle = stringField(body.displayTitle, 200);
  if (!originalTitle || !displayTitle) {
    return json({ error: "originalTitle and displayTitle are required (max. 200 characters)." }, 400);
  }
  const releaseYear = body.releaseYear === null || body.releaseYear === undefined || body.releaseYear === ""
    ? null : Number(body.releaseYear);
  if (releaseYear !== null && (!Number.isInteger(releaseYear) || releaseYear < 1888 || releaseYear > 2200)) {
    return json({ error: "releaseYear must be a valid year." }, 400);
  }
  const difficulty = body.difficulty === undefined || body.difficulty === null || body.difficulty === ""
    ? null : body.difficulty;
  if (difficulty !== null && !["easy", "medium", "hard"].includes(String(difficulty))) {
    return json({ error: "difficulty must be easy, medium or hard." }, 400);
  }
  const overview = body.overview === undefined || body.overview === "" ? null : stringField(body.overview, 3000);
  const director = body.director === undefined || body.director === "" ? null : stringField(body.director, 300);
  if (body.overview && !overview) return json({ error: "overview is too long or invalid." }, 400);
  if (body.director && !director) return json({ error: "director is too long or invalid." }, 400);

  const id = crypto.randomUUID();
  await db.prepare(`
    INSERT INTO movies (id, original_title, display_title, release_year, overview, director, difficulty, validation_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'draft')
  `).bind(id, originalTitle, displayTitle, releaseYear, overview, director, difficulty).run();
  await writeCatalogAudit(db, id, "movie.created", { displayTitle, releaseYear });
  return json({ id, status: "draft", message: "Movie draft created." }, 201);
}

async function handleAdminMovieDetail(movieId: string, db: D1Database): Promise<Response> {
  const movie = await db.prepare("SELECT * FROM movies WHERE id = ?").bind(movieId).first();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const [aliases, images, clues, facts] = await Promise.all([
    db.prepare("SELECT * FROM movie_aliases WHERE movie_id = ? ORDER BY locale, alias").bind(movieId).all(),
    db.prepare("SELECT * FROM movie_images WHERE movie_id = ? ORDER BY position").bind(movieId).all(),
    db.prepare("SELECT * FROM movie_clues WHERE movie_id = ? ORDER BY position").bind(movieId).all(),
    db.prepare("SELECT * FROM movie_facts WHERE movie_id = ? ORDER BY created_at").bind(movieId).all(),
  ]);
  return json({ movie, aliases: aliases.results, images: images.results, clues: clues.results, facts: facts.results });
}

async function handleAdminAddCatalogItem(
  request: Request,
  db: D1Database,
  movieId: string,
  kind: "aliases" | "images" | "clues" | "facts",
): Promise<Response> {
  const exists = await db.prepare("SELECT id FROM movies WHERE id = ?").bind(movieId).first();
  if (!exists) return json({ error: "Movie not found." }, 404);
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const id = crypto.randomUUID();

  if (kind === "aliases") {
    const alias = stringField(body.alias, 200);
    const locale = stringField(body.locale ?? "pt-BR", 20);
    if (!alias || !locale) return json({ error: "alias and locale are required." }, 400);
    const normalizedAlias = normalizeAnswer(alias);
    if (!normalizedAlias) return json({ error: "Alias cannot be normalized." }, 400);
    try {
      await db.prepare(`INSERT INTO movie_aliases (id, movie_id, alias, normalized_alias, locale, is_primary)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(id, movieId, alias, normalizedAlias, locale, body.isPrimary === true ? 1 : 0).run();
    } catch {
      return json({ error: "This alias already exists for the selected locale." }, 409);
    }
  } else if (kind === "images") {
    const imageEntries = Array.isArray(body.images) ? body.images : [body];
    if (imageEntries.length < 1 || imageEntries.length > 5) {
      return json({ error: "Provide between 1 and 5 images." }, 400);
    }

    const existingRows = await db.prepare("SELECT position, image_reference FROM movie_images WHERE movie_id = ?")
      .bind(movieId).all();
    const existingImages = (existingRows.results ?? []) as Array<{ position: number; image_reference: string }>;
    const usedPositions = new Set(existingImages.map(image => Number(image.position)));
    const usedReferences = new Set(existingImages.map(image => image.image_reference.trim().replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase()));
    const newPositions = new Set<number>();
    const newReferences = new Set<string>();
    const newImageIds: string[] = [];
    const insertStatements: D1PreparedStatement[] = [];

    for (const entry of imageEntries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return json({ error: "Each image must be an object." }, 400);
      }
      const imageReference = stringField(entry.imageReference, 1000);
      const position = Number(entry.position);
      if (!imageReference || !Number.isInteger(position) || position < 1 || position > 5) {
        return json({ error: "Each image needs an imageReference and a position from 1 to 5." }, 400);
      }
      if (!(imageReference.startsWith("/") || /^https:\/\//i.test(imageReference))) {
        return json({ error: "Image reference must be a site-relative path or HTTPS URL." }, 400);
      }
      const imageKey = imageReference.trim().replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase();
      if (usedPositions.has(position) || newPositions.has(position)) {
        return json({ error: `Image position ${position} is already occupied or duplicated in this batch.` }, 409);
      }
      if (usedReferences.has(imageKey) || newReferences.has(imageKey)) {
        return json({ error: "An image reference is already registered for this movie or duplicated in this batch." }, 409);
      }

      const imageId = crypto.randomUUID();
      newImageIds.push(imageId);
      newPositions.add(position);
      newReferences.add(imageKey);
      insertStatements.push(db.prepare(`INSERT INTO movie_images
        (id, movie_id, image_reference, source_name, source_asset_id, attribution_text, position, validation_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`)
        .bind(imageId, movieId, imageReference, stringField(entry.sourceName ?? "Manual", 100),
          stringField(entry.sourceAssetId, 200), entry.attributionText === undefined ? null : stringField(entry.attributionText, 500), position));
    }

    try {
      await db.batch(insertStatements);
    } catch {
      return json({ error: "One or more images could not be saved. No image from this batch was added." }, 409);
    }
    await Promise.all(newImageIds.map(itemId => writeCatalogAudit(db, movieId, "movie.images.created", { itemId })));
    return json({ id: newImageIds[0], ids: newImageIds, count: newImageIds.length, validationStatus: "pending" }, 201);
  } else if (kind === "clues") {
    const clueText = stringField(body.clueText, 1000);
    const position = Number(body.position);
    if (!clueText || !Number.isInteger(position) || position < 1 || position > 5) {
      return json({ error: "clueText and a position from 1 to 5 are required." }, 400);
    }
    try {
      await db.prepare(`INSERT INTO movie_clues (id, movie_id, position, clue_text, source_notes, validation_status)
        VALUES (?, ?, ?, ?, ?, 'pending')`)
        .bind(id, movieId, position, clueText, stringField(body.sourceNotes, 1000)).run();
    } catch {
      return json({ error: "A clue already exists at this position, or the clue data is invalid." }, 409);
    }
  } else {
    const factText = stringField(body.factText, 1500);
    const sourceTitle = stringField(body.sourceTitle, 200);
    const sourceUrl = stringField(body.sourceUrl, 1000);
    if (!factText || !sourceTitle || !sourceUrl || !/^https:\/\//i.test(sourceUrl)) {
      return json({ error: "factText, sourceTitle and an HTTPS sourceUrl are required." }, 400);
    }
    await db.prepare(`INSERT INTO movie_facts
      (id, movie_id, fact_text, source_title, source_url, validation_status)
      VALUES (?, ?, ?, ?, ?, 'pending')`)
      .bind(id, movieId, factText, sourceTitle, sourceUrl).run();
  }

  await writeCatalogAudit(db, movieId, `movie.${kind}.created`, { itemId: id });
  return json({ id, validationStatus: "pending" }, 201);
}

function saoPauloLocalDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function ensureImageNotLockedByUpcomingChallenge(db: D1Database, movieId: string): Promise<Response | null> {
  const today = saoPauloLocalDate();
  const challenge = await db.prepare(`SELECT local_date, status FROM challenges WHERE movie_id = ?
    AND local_date >= ? AND status IN ('active', 'scheduled') ORDER BY local_date LIMIT 1`)
    .bind(movieId, today).first<{ local_date: string; status: string }>();
  if (challenge) return json({ error: `As imagens deste filme estão protegidas porque existe um desafio ${challenge.status === "active" ? "ativo" : "agendado"} para ${challenge.local_date}.` }, 409);
  return null;
}

async function handleAdminLinkMovieToTmdb(request: Request, db: D1Database, movieId: string): Promise<Response> {
  const movie = await db.prepare("SELECT id, tmdb_id, display_title FROM movies WHERE id = ?")
    .bind(movieId).first<{ id: string; tmdb_id: number | null; display_title: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const tmdbId = Number(body.tmdbId);
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return json({ error: "A valid TMDB movie ID is required." }, 400);
  const duplicate = await db.prepare("SELECT id, display_title FROM movies WHERE tmdb_id = ? AND id <> ?")
    .bind(tmdbId, movieId).first<{ id: string; display_title: string }>();
  if (duplicate) return json({ error: `This TMDB ID is already linked to another catalog movie: ${duplicate.display_title}.` }, 409);
  await db.batch([
    db.prepare("UPDATE movies SET tmdb_id = ?, updated_at = ? WHERE id = ?")
      .bind(tmdbId, new Date().toISOString(), movieId),
    db.prepare("INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, 'movie.tmdb.linked', ?)")
      .bind(crypto.randomUUID(), movieId, JSON.stringify({ tmdbId, previousTmdbId: movie.tmdb_id })),
  ]);
  return json({ id: movieId, tmdbId, linked: true });
}

async function handleAdminUpdateMovieImage(request: Request, db: D1Database, movieId: string, imageId: string): Promise<Response> {
  const movie = await db.prepare("SELECT id, validation_status FROM movies WHERE id = ?").bind(movieId).first<{ id: string; validation_status: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const image = await db.prepare("SELECT id, image_reference, position FROM movie_images WHERE id = ? AND movie_id = ?")
    .bind(imageId, movieId).first<{ id: string; image_reference: string; position: number }>();
  if (!image) return json({ error: "Image not found for this movie." }, 404);
  const locked = await ensureImageNotLockedByUpcomingChallenge(db, movieId);
  if (locked) return locked;
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const imageReference = stringField(body.imageReference, 1000);
  const position = Number(body.position);
  if (!imageReference || !(imageReference.startsWith("/") || /^https:\/\//i.test(imageReference))) {
    return json({ error: "Image reference must be a site-relative path or HTTPS URL." }, 400);
  }
  if (!Number.isInteger(position) || position < 1 || position > 5) return json({ error: "Position must be between 1 and 5." }, 400);
  const duplicate = await db.prepare("SELECT id FROM movie_images WHERE movie_id = ? AND position = ? AND id <> ?")
    .bind(movieId, position, imageId).first<{ id: string }>();
  if (duplicate) return json({ error: "Another image already occupies this position." }, 409);
  const changedReference = image.image_reference !== imageReference;
  const changedScene = changedReference || image.position !== position;
  try {
    await db.batch([
      db.prepare(`UPDATE movie_images SET image_reference = ?, source_name = ?, source_asset_id = ?, attribution_text = ?, position = ?,
        validation_status = CASE WHEN ? = 1 THEN 'pending' ELSE validation_status END WHERE id = ? AND movie_id = ?`)
        .bind(imageReference, stringField(body.sourceName ?? "Manual", 100), stringField(body.sourceAssetId, 200),
          body.attributionText == null ? null : stringField(body.attributionText, 500), position, changedScene ? 1 : 0, imageId, movieId),
      db.prepare("UPDATE movies SET validation_status = CASE WHEN validation_status = 'approved' AND ? = 1 THEN 'pending' ELSE validation_status END, updated_at = ? WHERE id = ?").bind(changedScene ? 1 : 0, new Date().toISOString(), movieId),
      db.prepare("INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, 'movie.image.updated', ?)")
        .bind(crypto.randomUUID(), movieId, JSON.stringify({ imageId, position, changedScene, validationStatus: changedScene ? "pending" : "unchanged" })),
    ]);
  } catch {
    return json({ error: "Image could not be updated. Check the position and image data." }, 409);
  }
  return json({ id: imageId, position, validationStatus: changedScene ? "pending" : "unchanged", movieStatus: changedScene && movie.validation_status === "approved" ? "pending" : movie.validation_status, updated: true });
}

async function handleAdminDeleteMovieImage(db: D1Database, movieId: string, imageId: string): Promise<Response> {
  const movie = await db.prepare("SELECT id, validation_status FROM movies WHERE id = ?").bind(movieId).first<{ id: string; validation_status: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const image = await db.prepare("SELECT id, position FROM movie_images WHERE id = ? AND movie_id = ?")
    .bind(imageId, movieId).first<{ id: string; position: number }>();
  if (!image) return json({ error: "Image not found for this movie." }, 404);
  const locked = await ensureImageNotLockedByUpcomingChallenge(db, movieId);
  if (locked) return locked;
  await db.batch([
    db.prepare("DELETE FROM movie_images WHERE id = ? AND movie_id = ?").bind(imageId, movieId),
    db.prepare("UPDATE movies SET validation_status = CASE WHEN validation_status = 'approved' THEN 'pending' ELSE validation_status END, updated_at = ? WHERE id = ?").bind(new Date().toISOString(), movieId),
    db.prepare("INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, 'movie.image.deleted', ?)")
      .bind(crypto.randomUUID(), movieId, JSON.stringify({ imageId, position: image.position })),
  ]);
  const remaining = await db.prepare("SELECT id FROM movie_images WHERE id = ? AND movie_id = ?")
    .bind(imageId, movieId).first<{ id: string }>();
  if (remaining) return json({ error: "Image could not be deleted." }, 409);
  return json({ id: imageId, deleted: true });
}

async function handleAdminUpdateTextCatalogItem(
  request: Request,
  db: D1Database,
  movieId: string,
  kind: "clues" | "facts",
  itemId: string,
): Promise<Response> {
  const movie = await db.prepare("SELECT id, validation_status FROM movies WHERE id = ?")
    .bind(movieId).first<{ id: string; validation_status: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const table = kind === "clues" ? "movie_clues" : "movie_facts";
  const current = await db.prepare(`SELECT * FROM ${table} WHERE id = ? AND movie_id = ?`)
    .bind(itemId, movieId).first<Record<string, any>>();
  if (!current) return json({ error: "Catalog item not found for this movie." }, 404);
  const locked = await ensureImageNotLockedByUpcomingChallenge(db, movieId);
  if (locked) return locked;
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);

  let changed = false;
  let details: Record<string, unknown>;
  if (kind === "clues") {
    const clueText = stringField(body.clueText, 1000);
    const position = Number(body.position);
    if (!clueText || !Number.isInteger(position) || position < 1 || position > 5) {
      return json({ error: "clueText and a position from 1 to 5 are required." }, 400);
    }
    const duplicate = await db.prepare("SELECT id FROM movie_clues WHERE movie_id = ? AND position = ? AND id <> ?")
      .bind(movieId, position, itemId).first<{ id: string }>();
    if (duplicate) return json({ error: "Another clue already occupies this position." }, 409);
    changed = current.clue_text !== clueText || Number(current.position) !== position;
    details = { itemId, position, changed };
    await db.prepare(`UPDATE movie_clues SET clue_text = ?, position = ?, validation_status = CASE WHEN ? = 1 THEN 'pending' ELSE validation_status END
      WHERE id = ? AND movie_id = ?`)
      .bind(clueText, position, changed ? 1 : 0, itemId, movieId).run();
  } else {
    const factText = stringField(body.factText, 1500);
    const sourceTitle = stringField(body.sourceTitle, 200);
    const sourceUrl = stringField(body.sourceUrl, 1000);
    if (!factText || !sourceTitle || !sourceUrl || !/^https:\/\//i.test(sourceUrl)) {
      return json({ error: "factText, sourceTitle and an HTTPS sourceUrl are required." }, 400);
    }
    changed = current.fact_text !== factText || current.source_title !== sourceTitle || current.source_url !== sourceUrl;
    details = { itemId, changed };
    await db.prepare(`UPDATE movie_facts SET fact_text = ?, source_title = ?, source_url = ?,
      validation_status = CASE WHEN ? = 1 THEN 'pending' ELSE validation_status END WHERE id = ? AND movie_id = ?`)
      .bind(factText, sourceTitle, sourceUrl, changed ? 1 : 0, itemId, movieId).run();
  }
  await db.batch([
    db.prepare("UPDATE movies SET validation_status = CASE WHEN validation_status = 'approved' AND ? = 1 THEN 'pending' ELSE validation_status END, updated_at = ? WHERE id = ?")
      .bind(changed ? 1 : 0, new Date().toISOString(), movieId),
    db.prepare("INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, ?, ?)")
      .bind(crypto.randomUUID(), movieId, `movie.${kind}.updated`, JSON.stringify(details)),
  ]);
  return json({ id: itemId, updated: true, changed, validationStatus: changed ? "pending" : current.validation_status });
}

async function handleAdminDeleteTextCatalogItem(
  db: D1Database,
  movieId: string,
  kind: "clues" | "facts",
  itemId: string,
): Promise<Response> {
  const movie = await db.prepare("SELECT id FROM movies WHERE id = ?").bind(movieId).first<{ id: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const table = kind === "clues" ? "movie_clues" : "movie_facts";
  const current = await db.prepare(`SELECT id, ${kind === "clues" ? "position" : "source_title"} AS item_label FROM ${table} WHERE id = ? AND movie_id = ?`)
    .bind(itemId, movieId).first<{ id: string; item_label: string | number }>();
  if (!current) return json({ error: "Catalog item not found for this movie." }, 404);
  const locked = await ensureImageNotLockedByUpcomingChallenge(db, movieId);
  if (locked) return locked;
  await db.batch([
    db.prepare(`DELETE FROM ${table} WHERE id = ? AND movie_id = ?`).bind(itemId, movieId),
    db.prepare("UPDATE movies SET validation_status = CASE WHEN validation_status = 'approved' THEN 'pending' ELSE validation_status END, updated_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), movieId),
    db.prepare("INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, ?, ?)")
      .bind(crypto.randomUUID(), movieId, `movie.${kind}.deleted`, JSON.stringify({ itemId, itemLabel: current.item_label })),
  ]);
  return json({ id: itemId, deleted: true });
}

async function handleAdminValidateItem(request: Request, db: D1Database): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Invalid JSON body." }, 400);
  const kind = body.kind;
  const id = stringField(body.id, 100);
  const status = body.status;
  if (!id || !["image", "clue", "fact"].includes(String(kind)) || !["approved", "rejected", "pending"].includes(String(status))) {
    return json({ error: "Provide a valid kind, id and status." }, 400);
  }
  const table = kind === "image" ? "movie_images" : kind === "clue" ? "movie_clues" : "movie_facts";
  const result = await db.prepare(`UPDATE ${table} SET validation_status = ? WHERE id = ?`)
    .bind(status, id).run();
  if ((result.meta.changes ?? 0) !== 1) return json({ error: "Catalog item not found." }, 404);
  await writeCatalogAudit(db, null, `catalog.${kind}.${status}`, { itemId: id });
  return json({ id, validationStatus: status });
}

async function handleAdminDeleteDraftMovie(movieId: string, db: D1Database): Promise<Response> {
  const movie = await db.prepare("SELECT id, display_title, validation_status, tmdb_id FROM movies WHERE id = ?")
    .bind(movieId).first<{ id: string; display_title: string; validation_status: string; tmdb_id: number | null }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  if (movie.validation_status !== "draft") {
    return json({ error: "Only draft movies can be deleted from this endpoint." }, 409);
  }
  const challenge = await db.prepare("SELECT id, status FROM challenges WHERE movie_id = ? LIMIT 1")
    .bind(movieId).first<{ id: string; status: string }>();
  if (challenge) {
    return json({ error: "This draft is linked to a challenge and cannot be deleted. Archive or cancel the challenge first." }, 409);
  }
  // D1 batch runs transactionally: the audit record and conditional delete commit together.
  const audit = db.prepare(`INSERT INTO catalog_audit_log (id, movie_id, action, details_json)
    SELECT ?, id, 'movie.draft.deleted', ? FROM movies
    WHERE id = ? AND validation_status = 'draft'
      AND NOT EXISTS (SELECT 1 FROM challenges WHERE movie_id = ?)`)
    .bind(crypto.randomUUID(), JSON.stringify({ displayTitle: movie.display_title }), movieId, movieId);
  const deletion = db.prepare(`DELETE FROM movies WHERE id = ? AND validation_status = 'draft'
    AND NOT EXISTS (SELECT 1 FROM challenges WHERE movie_id = ?)`).bind(movieId, movieId);
  // Release the TMDB candidate BEFORE deleting the movie in this transaction.
  // The imported_movie_id FK is ON DELETE SET NULL, which otherwise clears the
  // reference before a post-delete UPDATE can match it. Also match the TMDB ID
  // to repair candidates whose FK was nulled by an earlier delete.
  const releaseTmdbCandidate = movie.tmdb_id === null ? null : db.prepare(`UPDATE catalog_import_candidates
    SET status = 'pending', imported_movie_id = NULL, reviewed_at = NULL
    WHERE provider = 'tmdb' AND external_id = ? AND status = 'imported'
      AND (imported_movie_id = ? OR imported_movie_id IS NULL)
      AND EXISTS (SELECT 1 FROM movies WHERE id = ? AND validation_status = 'draft')
      AND NOT EXISTS (SELECT 1 FROM challenges WHERE movie_id = ?)`)
    .bind(String(movie.tmdb_id), movieId, movieId, movieId);
  await db.batch(releaseTmdbCandidate ? [audit, releaseTmdbCandidate, deletion] : [audit, deletion]);

  // D1 batch metadata can be missing or stale in some local/runtime contexts.
  // Confirm the outcome against the source row instead of relying on meta.changes,
  // which could return a false 409 after the DELETE has already committed.
  const remainingMovie = await db.prepare("SELECT id FROM movies WHERE id = ?")
    .bind(movieId).first<{ id: string }>();
  if (remainingMovie) {
    return json({ error: "Draft could not be deleted because its status changed or a challenge now references it." }, 409);
  }
  return json({ id: movieId, deleted: true, message: "Draft deleted." });
}

async function handleAdminApproveMovie(movieId: string, db: D1Database): Promise<Response> {
  const movie = await db.prepare("SELECT id, validation_status FROM movies WHERE id = ?")
    .bind(movieId).first<{ id: string; validation_status: string }>();
  if (!movie) return json({ error: "Movie not found." }, 404);
  const [aliases, images, clues, facts] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS count FROM movie_aliases WHERE movie_id = ?").bind(movieId).first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM movie_images WHERE movie_id = ? AND validation_status = 'approved'").bind(movieId).first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM movie_clues WHERE movie_id = ? AND validation_status = 'approved'").bind(movieId).first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM movie_facts WHERE movie_id = ? AND validation_status = 'approved'").bind(movieId).first<{ count: number }>(),
  ]);
  const requirements = {
    aliases: aliases?.count ?? 0,
    approvedImages: images?.count ?? 0,
    approvedClues: clues?.count ?? 0,
    approvedFacts: facts?.count ?? 0,
  };
  if (requirements.aliases < 1 || requirements.approvedImages < 5 || requirements.approvedClues < 5 || requirements.approvedFacts < 1) {
    return json({
      error: "Movie does not meet the catalog approval requirements.",
      requirements,
      required: { aliases: 1, approvedImages: 5, approvedClues: 5, approvedFacts: 1 },
    }, 409);
  }
  await db.prepare("UPDATE movies SET validation_status = 'approved', updated_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), movieId).run();
  await writeCatalogAudit(db, movieId, "movie.approved", requirements);
  return json({ id: movieId, validationStatus: "approved", requirements });
}


interface TmdbMovieResult {
  id: number;
  title: string;
  original_title: string;
  release_date?: string;
  overview?: string;
  popularity?: number;
  vote_average?: number;
  vote_count?: number;
  poster_path?: string | null;
}

async function handleTmdbSearch(url: URL, env: Env): Promise<Response> {
  const token = env.TMDB_READ_ACCESS_TOKEN;
  if (!token) return json({ error: "TMDB não configurada. Adicione TMDB_READ_ACCESS_TOKEN ao arquivo .dev.vars e reinicie o Worker." }, 503);
  const query = (url.searchParams.get("query") ?? "").trim();
  if (query.length < 2 || query.length > 100) return json({ error: "Digite entre 2 e 100 caracteres para pesquisar." }, 400);
  const page = Number(url.searchParams.get("page") ?? "1");
  if (!Number.isInteger(page) || page < 1 || page > 5) return json({ error: "Página inválida." }, 400);

  const endpoint = new URL("https://api.themoviedb.org/3/search/movie");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("language", "pt-BR");
  endpoint.searchParams.set("include_adult", "false");
  endpoint.searchParams.set("page", String(page));
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!response.ok) {
    console.error("TMDB search failed with status:", response.status);
    return json({ error: response.status === 401 ? "Credencial TMDB inválida. Confira o Read Access Token." : response.status === 429 ? "Limite de requisições TMDB atingido. Aguarde um pouco e tente novamente." : "A TMDB não respondeu à pesquisa. Tente novamente." }, response.status === 401 ? 502 : response.status === 429 ? 429 : 502);
  }
  const payload = await response.json() as { page?: number; total_pages?: number; results?: TmdbMovieResult[] };
  const results = (payload.results ?? []).slice(0, 20).map((movie) => ({
    tmdbId: movie.id,
    title: movie.title,
    originalTitle: movie.original_title || movie.title,
    releaseYear: movie.release_date && /^\d{4}/.test(movie.release_date) ? Number(movie.release_date.slice(0, 4)) : null,
    overview: movie.overview ?? "",
    popularity: Number.isFinite(movie.popularity) ? movie.popularity : null,
    voteAverage: Number.isFinite(movie.vote_average) ? movie.vote_average : null,
    voteCount: Number.isFinite(movie.vote_count) ? movie.vote_count : null,
    posterPath: movie.poster_path ?? null,
    sourceUrl: `https://www.themoviedb.org/movie/${movie.id}`,
  }));
  return json({ page: payload.page ?? page, totalPages: Math.min(payload.total_pages ?? 1, 5), results });
}

interface TmdbSuggestionMovie {
  title: string;
  release_date?: string;
}

async function handleTmdbSuggestions(url: URL, env: Env): Promise<Response> {
  const token = env.TMDB_READ_ACCESS_TOKEN;
  if (!token) {
    return json({ error: "Sugestões de filmes indisponíveis no momento." }, 503);
  }

  const query = (url.searchParams.get("query") ?? "").trim().replace(/\s+/g, " ");
  if (query.length < 3 || query.length > 100) {
    return json({ error: "Digite entre 3 e 100 caracteres para pesquisar." }, 400);
  }

  // Normalizar a chave permite que buscas iguais compartilhem o cache na borda.
  const normalizedQuery = query.toLocaleLowerCase("pt-BR");
  const cacheUrl = new URL(url.toString());
  cacheUrl.pathname = "/api/tmdb/suggestions";
  cacheUrl.search = new URLSearchParams({ query: normalizedQuery }).toString();
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  let cache: Cache | undefined;

  try {
    // O tipo padrão de CacheStorage não declara `default`, mas o Cloudflare Workers disponibiliza essa propriedade.
    cache = (caches as CacheStorage & { default: Cache }).default;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {
    // O cache é uma otimização; a busca continua funcionando sem ele.
  }

  const endpoint = new URL("https://api.themoviedb.org/3/search/movie");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("language", "pt-BR");
  endpoint.searchParams.set("include_adult", "false");
  endpoint.searchParams.set("page", "1");

  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });

  if (!response.ok) {
    console.error("TMDB suggestions failed with status:", response.status);
    return json({
      error: response.status === 429
        ? "As sugestões estão temporariamente indisponíveis. Você ainda pode digitar sua resposta."
        : "Não foi possível consultar as sugestões de filmes.",
    }, response.status === 429 ? 429 : 502);
  }

  const payload = await response.json() as { results?: TmdbSuggestionMovie[] };
  const seen = new Set<string>();
  const suggestions = (payload.results ?? [])
    .map((movie) => ({
      title: (movie.title ?? "").trim(),
      releaseYear: movie.release_date && /^\d{4}/.test(movie.release_date)
        ? Number(movie.release_date.slice(0, 4))
        : null,
    }))
    .filter((movie) => {
      if (!movie.title) return false;
      const key = movie.title.toLocaleLowerCase("pt-BR");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);

  const result = json({ suggestions }, 200, {
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });

  try {
    if (cache) await cache.put(cacheKey, result.clone());
  } catch {
    // Falhas no cache não devem impedir o jogador de responder.
  }

  return result;
}

interface TmdbImageResult {
  file_path: string;
  width?: number;
  height?: number;
  aspect_ratio?: number;
  vote_average?: number;
  vote_count?: number;
}

async function handleTmdbMovieImages(tmdbIdText: string, env: Env): Promise<Response> {
  const token = env.TMDB_READ_ACCESS_TOKEN;
  if (!token) return json({ error: "TMDB não configurada. Adicione TMDB_READ_ACCESS_TOKEN ao arquivo .dev.vars e reinicie o Worker." }, 503);
  const tmdbId = Number(tmdbIdText);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return json({ error: "ID TMDB inválido." }, 400);

  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const imagesUrl = new URL(`https://api.themoviedb.org/3/movie/${tmdbId}/images`);
  imagesUrl.searchParams.set("include_image_language", "en,null");
  const [imagesResponse, configurationResponse] = await Promise.all([
    fetch(imagesUrl, { headers }),
    fetch("https://api.themoviedb.org/3/configuration", { headers }),
  ]);
  if (!imagesResponse.ok || !configurationResponse.ok) {
    const status = imagesResponse.status === 401 || configurationResponse.status === 401 ? 401
      : imagesResponse.status === 429 || configurationResponse.status === 429 ? 429 : 502;
    console.error("TMDB image lookup failed:", imagesResponse.status, configurationResponse.status);
    return json({ error: status === 401 ? "Credencial TMDB inválida. Confira o Read Access Token." : status === 429 ? "Limite de requisições TMDB atingido. Aguarde e tente novamente." : "Não foi possível consultar as imagens da TMDB." }, status === 401 ? 502 : status);
  }
  const payload = await imagesResponse.json() as { backdrops?: TmdbImageResult[] };
  const configuration = await configurationResponse.json() as { images?: { secure_base_url?: string; backdrop_sizes?: string[] } };
  const baseUrl = configuration.images?.secure_base_url;
  if (!baseUrl || !/^https:\/\//i.test(baseUrl)) return json({ error: "A TMDB retornou uma configuração de imagens inválida." }, 502);
  const sizes = configuration.images?.backdrop_sizes ?? [];
  const imageSize = sizes.includes("w780") ? "w780" : sizes.includes("w1280") ? "w1280" : "original";
  const backdrops = (payload.backdrops ?? []).filter(image => typeof image.file_path === "string" && image.file_path.startsWith("/"))
    .slice(0, 40).map(image => ({
      filePath: image.file_path,
      imageUrl: `${baseUrl}${imageSize}${image.file_path}`,
      width: image.width ?? null,
      height: image.height ?? null,
      aspectRatio: image.aspect_ratio ?? null,
      voteAverage: image.vote_average ?? null,
      voteCount: image.vote_count ?? null,
      sourceUrl: `https://www.themoviedb.org/movie/${tmdbId}/images/backdrops`,
    }));
  return json({ tmdbId, count: backdrops.length, backdrops });
}

async function handleAdminCandidates(url: URL, db: D1Database): Promise<Response> {
  const requestedStatus = url.searchParams.get("status") ?? "pending";
  const allowedStatuses = ["pending", "rejected", "imported", "all"];
  if (!allowedStatuses.includes(requestedStatus)) {
    return json({ error: "Invalid candidate status filter." }, 400);
  }
  const result = requestedStatus === "all"
    ? await db.prepare(`SELECT id, provider, external_id, original_title, display_title, release_year,
        overview, popularity_score, vote_average, vote_count, source_url, status,
        imported_movie_id, rejection_reason, discovered_at, reviewed_at
      FROM catalog_import_candidates ORDER BY discovered_at DESC LIMIT 100`).all()
    : await db.prepare(`SELECT id, provider, external_id, original_title, display_title, release_year,
        overview, popularity_score, vote_average, vote_count, source_url, status,
        imported_movie_id, rejection_reason, discovered_at, reviewed_at
      FROM catalog_import_candidates WHERE status = ?
      ORDER BY popularity_score DESC, discovered_at DESC LIMIT 100`).bind(requestedStatus).all();
  return json({ candidates: result.results });
}

async function handleReviewTmdbCandidate(candidateId: string, action: "reject" | "restore", db: D1Database): Promise<Response> {
  const candidate = await db.prepare(`SELECT id, external_id, status FROM catalog_import_candidates WHERE id = ?`)
    .bind(candidateId).first<{ id: string; external_id: string; status: string }>();
  if (!candidate) return json({ error: "Candidato não encontrado." }, 404);

  if (action === "reject") {
    if (candidate.status !== "pending") return json({ error: "Somente candidatos pendentes podem ser rejeitados." }, 409);
    const update = await db.prepare(`UPDATE catalog_import_candidates SET status = 'rejected', rejection_reason = 'Rejected by admin', reviewed_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(new Date().toISOString(), candidateId).run();
    if ((update.meta.changes ?? 0) !== 1) return json({ error: "O status do candidato mudou. Atualize a lista e tente novamente." }, 409);
    await writeCatalogAudit(db, null, "tmdb.candidate.rejected", { candidateId, tmdbId: Number(candidate.external_id) });
    return json({ id: candidateId, status: "rejected", message: "Candidato rejeitado." });
  }

  if (candidate.status !== "rejected") return json({ error: "Somente candidatos rejeitados podem ser restaurados." }, 409);
  const existingMovie = await db.prepare("SELECT id FROM movies WHERE tmdb_id = ?")
    .bind(Number(candidate.external_id)).first<{ id: string }>();
  if (existingMovie) return json({ error: "Este filme já existe no catálogo; não é possível restaurar o candidato." }, 409);
  const update = await db.prepare(`UPDATE catalog_import_candidates SET status = 'pending', rejection_reason = NULL, reviewed_at = NULL, imported_movie_id = NULL WHERE id = ? AND status = 'rejected'`)
    .bind(candidateId).run();
  if ((update.meta.changes ?? 0) !== 1) return json({ error: "O status do candidato mudou. Atualize a lista e tente novamente." }, 409);
  await writeCatalogAudit(db, null, "tmdb.candidate.restored", { candidateId, tmdbId: Number(candidate.external_id) });
  return json({ id: candidateId, status: "pending", message: "Candidato restaurado para pendente." });
}

async function handleSaveTmdbCandidate(request: Request, db: D1Database): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "Corpo JSON inválido." }, 400);
  const externalId = Number(body.tmdbId);
  const originalTitle = stringField(body.originalTitle, 200);
  const displayTitle = stringField(body.title, 200);
  if (!Number.isInteger(externalId) || externalId <= 0 || !originalTitle || !displayTitle) {
    return json({ error: "Resultado TMDB inválido." }, 400);
  }
  const releaseYear = body.releaseYear === null || body.releaseYear === undefined ? null : Number(body.releaseYear);
  if (releaseYear !== null && (!Number.isInteger(releaseYear) || releaseYear < 1888 || releaseYear > 2200)) {
    return json({ error: "Ano de lançamento inválido." }, 400);
  }
  const overview = typeof body.overview === "string" ? body.overview.slice(0, 3000) : "";
  const popularity = Number(body.popularity);
  const voteAverage = Number(body.voteAverage);
  const voteCount = Number(body.voteCount);
  const id = crypto.randomUUID();
  await db.prepare(`INSERT OR IGNORE INTO catalog_import_candidates
    (id, provider, external_id, original_title, display_title, release_year, overview,
     popularity_score, vote_average, vote_count, source_url, status)
    VALUES (?, 'tmdb', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`)
    .bind(id, String(externalId), originalTitle, displayTitle, releaseYear, overview,
      Number.isFinite(popularity) ? popularity : null,
      Number.isFinite(voteAverage) ? voteAverage : null,
      Number.isFinite(voteCount) ? voteCount : null,
      `https://www.themoviedb.org/movie/${externalId}`).run();
  let saved = await db.prepare(`SELECT id, status, imported_movie_id FROM catalog_import_candidates WHERE provider = 'tmdb' AND external_id = ?`)
    .bind(String(externalId)).first<{ id: string; status: string; imported_movie_id: string | null }>();
  if (!saved) return json({ error: "Não foi possível salvar o candidato." }, 500);

  // Recover a stale imported candidate left behind when its draft was deleted.
  // The FK uses ON DELETE SET NULL, so imported_movie_id may already be NULL
  // while status remains 'imported'. Only reset it when no movie with this TMDB
  // ID exists; rejected candidates and genuinely imported movies stay protected.
  if (saved.status === "imported") {
    const existingMovie = await db.prepare("SELECT id FROM movies WHERE tmdb_id = ?")
      .bind(externalId).first<{ id: string }>();
    if (!existingMovie) {
      await db.prepare(`UPDATE catalog_import_candidates
        SET status = 'pending', imported_movie_id = NULL, reviewed_at = NULL
        WHERE id = ? AND status = 'imported'
          AND NOT EXISTS (SELECT 1 FROM movies WHERE tmdb_id = ?)`)
        .bind(saved.id, externalId).run();
      saved = await db.prepare(`SELECT id, status, imported_movie_id FROM catalog_import_candidates WHERE id = ?`)
        .bind(saved.id).first<{ id: string; status: string; imported_movie_id: string | null }>();
    }
  }
  if (!saved || saved.status !== "pending") return json({ error: "Este filme já foi importado ou revisado." }, 409);
  await writeCatalogAudit(db, null, "tmdb.candidate.saved", { tmdbId: externalId, candidateId: saved.id });
  return json({ id: saved.id, status: saved.status, message: "Candidato salvo para revisão." }, 201);
}

async function handleImportCandidate(candidateId: string, db: D1Database): Promise<Response> {
  const candidate = await db.prepare(`SELECT * FROM catalog_import_candidates WHERE id = ?`)
    .bind(candidateId).first<{ id: string; external_id: string; original_title: string; display_title: string | null; release_year: number | null; overview: string | null; popularity_score: number | null; status: string; imported_movie_id: string | null; source_url: string | null }>();
  if (!candidate) return json({ error: "Candidato não encontrado." }, 404);
  if (candidate.status !== "pending") return json({ error: "Este candidato já foi revisado." }, 409);
  const tmdbId = Number(candidate.external_id);
  const existing = await db.prepare("SELECT id FROM movies WHERE tmdb_id = ?").bind(tmdbId).first<{ id: string }>();
  if (existing) {
    await db.prepare("UPDATE catalog_import_candidates SET status = 'imported', imported_movie_id = ?, reviewed_at = ? WHERE id = ?")
      .bind(existing.id, new Date().toISOString(), candidate.id).run();
    return json({ id: existing.id, status: "existing", message: "Este filme já existe no catálogo." }, 409);
  }
  const movieId = crypto.randomUUID();
  const aliasId = crypto.randomUUID();
  const displayAliasId = crypto.randomUUID();
  const title = candidate.display_title || candidate.original_title;
  const normalized = normalizeAnswer(candidate.original_title);
  const normalizedDisplay = normalizeAnswer(title);
  const batch = [
    db.prepare(`INSERT INTO movies (id, tmdb_id, original_title, display_title, release_year, overview, popularity_score, difficulty, validation_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'medium', 'draft')`)
      .bind(movieId, tmdbId, candidate.original_title, title, candidate.release_year, candidate.overview, candidate.popularity_score),
    db.prepare(`INSERT INTO movie_aliases (id, movie_id, alias, normalized_alias, locale, is_primary)
      VALUES (?, ?, ?, ?, 'pt-BR', 1)`)
      .bind(aliasId, movieId, candidate.original_title, normalized),
    ...(normalizedDisplay && normalizedDisplay !== normalized ? [db.prepare(`INSERT INTO movie_aliases (id, movie_id, alias, normalized_alias, locale, is_primary)
      VALUES (?, ?, ?, ?, 'pt-BR', 0)`).bind(displayAliasId, movieId, title, normalizedDisplay)] : []),
    db.prepare(`UPDATE catalog_import_candidates SET status = 'imported', imported_movie_id = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(movieId, new Date().toISOString(), candidate.id),
    db.prepare(`INSERT INTO catalog_audit_log (id, movie_id, action, details_json) VALUES (?, ?, 'tmdb.candidate.imported', ?)`)
      .bind(crypto.randomUUID(), movieId, JSON.stringify({ candidateId: candidate.id, tmdbId })),
  ];
  try {
    await db.batch(batch);
  } catch (error) {
    console.error("TMDB candidate import failed:", error);
    return json({ error: "Não foi possível importar. Verifique se o filme ou alias já existe." }, 409);
  }
  return json({ id: movieId, status: "draft", message: "Filme importado como rascunho. Complete e valide o conteúdo antes de aprovar." }, 201);
}

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      try {
        const result = await publishDailyChallenge(env.DB);
        console.log("Daily challenge Cron result:", JSON.stringify(result));
        if (result.outcome === "no_scheduled_challenge" || result.outcome === "catalog_not_ready" || result.outcome === "publication_conflict") {
          console.error("Daily challenge was not published:", result.message);
        }
      } catch (error) {
        console.error("Daily challenge Cron failed:", error);
        throw error;
      }
    })());
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/admin/")) {
      if (!isAuthorizedAdmin(request, env)) {
        return json({ error: "Admin authorization required." }, env.ADMIN_TOKEN ? 401 : 503);
      }
      try {
        if (url.pathname === "/api/admin/catalog" && request.method === "GET") {
          return await handleAdminCatalog(env.DB);
        }
        if (url.pathname === "/api/admin/challenges/publish-daily" && request.method === "POST") {
          return json(await publishDailyChallenge(env.DB));
        }
        if (url.pathname === "/api/admin/challenges/replace-today" && request.method === "POST") {
          return await handleAdminReplaceTodayChallenge(request, env.DB);
        }
        if (url.pathname === "/api/admin/tmdb/search" && request.method === "GET") {
          return await handleTmdbSearch(url, env);
        }
        const tmdbImagesRoute = url.pathname.match(/^\/api\/admin\/tmdb\/movies\/(\d+)\/images$/);
        if (tmdbImagesRoute && request.method === "GET") {
          return await handleTmdbMovieImages(tmdbImagesRoute[1], env);
        }
        if (url.pathname === "/api/admin/tmdb/candidates" && request.method === "GET") {
          return await handleAdminCandidates(url, env.DB);
        }
        if (url.pathname === "/api/admin/tmdb/candidates" && request.method === "POST") {
          return await handleSaveTmdbCandidate(request, env.DB);
        }
        const candidateRoute = url.pathname.match(/^\/api\/admin\/tmdb\/candidates\/([^/]+)\/import$/);
        if (candidateRoute && request.method === "POST") {
          return await handleImportCandidate(decodeURIComponent(candidateRoute[1]), env.DB);
        }
        const candidateReviewRoute = url.pathname.match(/^\/api\/admin\/tmdb\/candidates\/([^/]+)\/(reject|restore)$/);
        if (candidateReviewRoute && request.method === "POST") {
          return await handleReviewTmdbCandidate(decodeURIComponent(candidateReviewRoute[1]), candidateReviewRoute[2] as "reject" | "restore", env.DB);
        }
        if (url.pathname === "/api/admin/movies" && request.method === "GET") {
          return await handleAdminMovieList(url, env.DB);
        }
        if (url.pathname === "/api/admin/movies" && request.method === "POST") {
          return await handleAdminCreateMovie(request, env.DB);
        }
        if (url.pathname === "/api/admin/catalog-items/validate" && request.method === "POST") {
          return await handleAdminValidateItem(request, env.DB);
        }
        const movieTmdbRoute = url.pathname.match(/^\/api\/admin\/movies\/([^/]+)\/tmdb$/);
        if (movieTmdbRoute && request.method === "POST") {
          return await handleAdminLinkMovieToTmdb(request, env.DB, decodeURIComponent(movieTmdbRoute[1]));
        }
        const movieTextItemRoute = url.pathname.match(/^\/api\/admin\/movies\/([^/]+)\/(clues|facts)\/([^/]+)$/);
        if (movieTextItemRoute) {
          const movieId = decodeURIComponent(movieTextItemRoute[1]);
          const kind = movieTextItemRoute[2] as "clues" | "facts";
          const itemId = decodeURIComponent(movieTextItemRoute[3]);
          if (request.method === "PUT") return await handleAdminUpdateTextCatalogItem(request, env.DB, movieId, kind, itemId);
          if (request.method === "DELETE") return await handleAdminDeleteTextCatalogItem(env.DB, movieId, kind, itemId);
        }
        const movieImageRoute = url.pathname.match(/^\/api\/admin\/movies\/([^/]+)\/images\/([^/]+)$/);
        if (movieImageRoute) {
          const movieId = decodeURIComponent(movieImageRoute[1]);
          const imageId = decodeURIComponent(movieImageRoute[2]);
          if (request.method === "PUT") return await handleAdminUpdateMovieImage(request, env.DB, movieId, imageId);
          if (request.method === "DELETE") return await handleAdminDeleteMovieImage(env.DB, movieId, imageId);
        }
        const deleteMovieRoute = url.pathname.match(/^\/api\/admin\/movies\/([^/]+)$/);
        if (deleteMovieRoute && request.method === "DELETE") {
          return await handleAdminDeleteDraftMovie(decodeURIComponent(deleteMovieRoute[1]), env.DB);
        }
        const movieRoute = url.pathname.match(/^\/api\/admin\/movies\/([^/]+)(?:\/(aliases|images|clues|facts|approve))?$/);
        if (movieRoute) {
          const movieId = decodeURIComponent(movieRoute[1]);
          const action = movieRoute[2];
          if (!action && request.method === "GET") return await handleAdminMovieDetail(movieId, env.DB);
          if (action === "approve" && request.method === "POST") return await handleAdminApproveMovie(movieId, env.DB);
          if (["aliases", "images", "clues", "facts"].includes(action ?? "") && request.method === "POST") {
            return await handleAdminAddCatalogItem(request, env.DB, movieId, action as "aliases" | "images" | "clues" | "facts");
          }
        }
      } catch (error) {
        console.error("Movie Challenge admin API error:", error);
        return json({ error: "An unexpected admin API error occurred." }, 500);
      }
      return json({ error: "Admin endpoint not found." }, 404);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
        if (result?.ok !== 1) throw new Error("D1 health query returned an unexpected result");
        return json({
          status: "ok",
          service: "movie-challenge-api",
          database: "connected",
          timestamp: new Date().toISOString(),
        });
      } catch {
        return json({
          status: "error",
          service: "movie-challenge-api",
          database: "unavailable",
          timestamp: new Date().toISOString(),
        }, 503);
      }
    }

    try {
      if (url.pathname === "/api/challenges/history" && request.method === "GET") {
        return await handleChallengeHistory(url, env.DB);
      }
      const historicalParticipationRoute = url.pathname.match(/^\/api\/challenges\/([^/]+)\/participation$/);
      if (historicalParticipationRoute) {
        const challengeId = decodeURIComponent(historicalParticipationRoute[1]);
        if (request.method === "POST") return await handleHistoricalParticipation(request, env.DB, challengeId, env.TMDB_READ_ACCESS_TOKEN);
        if (request.method === "GET") return await handleGetHistoricalParticipation(request, env.DB, challengeId, env.TMDB_READ_ACCESS_TOKEN);
      }
      const historicalGuessRoute = url.pathname.match(/^\/api\/challenges\/([^/]+)\/guess$/);
      if (historicalGuessRoute && request.method === "POST") {
        return await handleGuess(request, env.DB, env.TMDB_READ_ACCESS_TOKEN, decodeURIComponent(historicalGuessRoute[1]));
      }
      if (url.pathname === "/api/tmdb/suggestions" && request.method === "GET") {
        return await handleTmdbSuggestions(url, env);
      }
      if (url.pathname === "/api/challenge/current" && request.method === "GET") {
        return await handleCurrentChallenge(env.DB);
      }
      if (url.pathname === "/api/participation" && request.method === "POST") {
        return await handleStartParticipation(request, env.DB, env.TMDB_READ_ACCESS_TOKEN);
      }
      if (url.pathname === "/api/participation" && request.method === "GET") {
        return await handleGetParticipation(request, env.DB, env.TMDB_READ_ACCESS_TOKEN);
      }
      if (url.pathname === "/api/guess" && request.method === "POST") {
        return await handleGuess(request, env.DB, env.TMDB_READ_ACCESS_TOKEN);
      }
    } catch (error) {
      console.error("Movie Challenge API error:", error);
      return json({ error: "An unexpected server error occurred." }, 500);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "Endpoint not found" }, 404);
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
