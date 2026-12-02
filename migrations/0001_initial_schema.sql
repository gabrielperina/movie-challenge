-- Movie Challenge - initial D1 schema
-- All timestamps are stored as ISO-8601 UTC strings.


CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  email TEXT COLLATE NOCASE UNIQUE,
  auth_provider TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE guest_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT,
  claimed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE movies (
  id TEXT PRIMARY KEY NOT NULL,
  tmdb_id INTEGER UNIQUE,
  original_title TEXT NOT NULL,
  display_title TEXT NOT NULL,
  release_year INTEGER,
  overview TEXT,
  director TEXT,
  difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
  popularity_score REAL,
  validation_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (validation_status IN ('draft', 'pending', 'approved', 'rejected', 'archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE movie_aliases (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  normalized_alias TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'pt-BR',
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (movie_id, normalized_alias, locale)
);

CREATE TABLE movie_images (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  image_reference TEXT NOT NULL,
  source_name TEXT,
  source_asset_id TEXT,
  attribution_text TEXT,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 5),
  validation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (validation_status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (movie_id, position)
);

CREATE TABLE movie_clues (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 5),
  clue_text TEXT NOT NULL,
  source_notes TEXT,
  validation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (validation_status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (movie_id, position)
);

CREATE TABLE movie_facts (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  fact_text TEXT NOT NULL,
  source_title TEXT,
  source_url TEXT,
  validation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (validation_status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE challenges (
  id TEXT PRIMARY KEY NOT NULL,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE RESTRICT,
  scheduled_for_utc TEXT NOT NULL,
  local_date TEXT NOT NULL UNIQUE,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'active', 'archived', 'cancelled')),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (movie_id, local_date)
);

CREATE TABLE challenge_participations (
  id TEXT PRIMARY KEY NOT NULL,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  guest_session_id TEXT REFERENCES guest_sessions(id) ON DELETE SET NULL,
  attempts_used INTEGER NOT NULL DEFAULT 0 CHECK (attempts_used BETWEEN 0 AND 5),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score IN (0, 20, 40, 60, 80, 100)),
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'won', 'lost')),
  completed_at TEXT,
  first_result_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((user_id IS NOT NULL AND guest_session_id IS NULL) OR
         (user_id IS NULL AND guest_session_id IS NOT NULL))
);

CREATE TABLE challenge_guesses (
  id TEXT PRIMARY KEY NOT NULL,
  participation_id TEXT NOT NULL REFERENCES challenge_participations(id) ON DELETE CASCADE,
  guess_text TEXT NOT NULL,
  normalized_guess TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  attempt_number INTEGER NOT NULL CHECK (attempt_number BETWEEN 1 AND 5),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (participation_id, attempt_number)
);

CREATE UNIQUE INDEX idx_participations_user_challenge
  ON challenge_participations (challenge_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX idx_participations_guest_challenge
  ON challenge_participations (challenge_id, guest_session_id)
  WHERE guest_session_id IS NOT NULL;

CREATE UNIQUE INDEX idx_challenges_one_active
  ON challenges (status)
  WHERE status = 'active';

CREATE INDEX idx_movies_validation_status ON movies (validation_status);
CREATE INDEX idx_movie_aliases_normalized ON movie_aliases (normalized_alias);
CREATE INDEX idx_challenges_status_date ON challenges (status, local_date);
CREATE INDEX idx_participations_challenge_score ON challenge_participations (challenge_id, score DESC);
CREATE INDEX idx_guesses_participation ON challenge_guesses (participation_id, attempt_number);
