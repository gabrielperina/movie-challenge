import AdminPanel from "./AdminPanel";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowLeft, ArrowRight, Check, Clapperboard, HelpCircle, LoaderCircle,
  Search, Sparkles, Trophy, X, AlertCircle, History, ChevronDown, Share2, Download, MessageCircle, Instagram,
} from "lucide-react";

type Clue = { position: number; text: string };
type ImageItem = { position: number; image: string };
type Guess = { guess_text: string; is_correct: number; attempt_number: number };
type GameStatus = "in_progress" | "won" | "lost";
type TmdbSuggestion = { title: string; releaseYear: number | null };
type PreviousChallenge = { id: string; localDate: string };
type ChallengeHistoryPayload = {
  currentDate?: string;
  challenges?: PreviousChallenge[];
  hasMore?: boolean;
  nextCursor?: string | null;
};

function formatChallengeDate(date: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

function getChallengeDateLabel(date: string, currentDate: string): string {
  const difference = (Date.parse(`${currentDate}T12:00:00.000Z`) - Date.parse(`${date}T12:00:00.000Z`)) / 86_400_000;
  if (difference === 1) return "Ontem";
  if (difference === 2) return "Anteontem";
  return formatChallengeDate(date);
}

const suggestionCache = new Map<string, TmdbSuggestion[]>();

type GamePayload = {
  id?: string;
  correct?: boolean;
  participationId?: string;
  attemptsUsed?: number;
  attemptsRemaining?: number;
  score?: number;
  status?: GameStatus;
  unlockedCount?: number;
  images?: ImageItem[];
  clues?: Clue[];
  guesses?: Guess[];
  answer?: string;
  fact?: string | null;
  posterUrl?: string | null;
  challengeDate?: string;
  date?: string;
  scoreEligible?: boolean;
  error?: string;
  code?: string;
};


async function readJson(response: Response): Promise<GamePayload> {
  const payload = (await response.json()) as GamePayload;
  if (!response.ok) throw new Error(payload.error || "Não foi possível comunicar com o servidor.");
  return payload;
}

function App() {
  if (window.location.pathname.startsWith("/admin")) return <AdminPanel />;
  const startedRef = useRef(false);
  const skipNextSuggestionQuery = useRef(false);
  const requestedChallengeId = useRef(new URLSearchParams(window.location.search).get("challenge"));
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [answerInput, setAnswerInput] = useState("");
  const [suggestions, setSuggestions] = useState<TmdbSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [attempts, setAttempts] = useState(0);
  const [score, setScore] = useState(0);
  const [status, setStatus] = useState<GameStatus>("in_progress");
  const [images, setImages] = useState<ImageItem[]>([]);
  const [clues, setClues] = useState<Clue[]>([]);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [revealedAnswer, setRevealedAnswer] = useState("");
  const [fact, setFact] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showRules, setShowRules] = useState(false);
  const [imageReveal, setImageReveal] = useState(false);
  const [feedbackKind, setFeedbackKind] = useState<"success" | "failure" | null>(null);
  const [isHistorical, setIsHistorical] = useState(Boolean(requestedChallengeId.current));
  const [scoreEligible, setScoreEligible] = useState(false);
  const [challengeDate, setChallengeDate] = useState("");
  const [previousChallenges, setPreviousChallenges] = useState<PreviousChallenge[]>([]);
  const [historyCurrentDate, setHistoryCurrentDate] = useState("");
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!shareOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [shareOpen]);

  const finished = status !== "in_progress";
  const scoreByAttempt = [100, 80, 60, 40, 20];
  const nextScore = scoreByAttempt[attempts] ?? 0;
  const won = status === "won";
  const unlockedCount = Math.min(5, Math.max(images.length, clues.length));
  const activeImage = images.find((item) => item.position === selectedIndex + 1);
  const activeClue = clues.find((item) => item.position === selectedIndex + 1);
  // Keep the history anchored to today's date, even while an older challenge
  // is open. The user can navigate to any published day from the same list.
  const visiblePreviousChallenges = previousChallenges;

  useEffect(() => {
    if (!imageReveal) return;
    const timeout = window.setTimeout(() => setImageReveal(false), 1450);
    return () => window.clearTimeout(timeout);
  }, [imageReveal]);

  useEffect(() => {
    if (skipNextSuggestionQuery.current) {
      skipNextSuggestionQuery.current = false;
      setSuggestions([]);
      setSuggestionsOpen(false);
      setSuggestionsLoading(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    if (historyExpanded) {
      setSuggestionsOpen(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    const query = answerInput.trim().replace(/\s+/g, " ");
    if (finished || query.length < 3) {
      setSuggestions([]);
      setSuggestionsOpen(false);
      setSuggestionsLoading(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    const cacheKey = query.toLocaleLowerCase("pt-BR");
    const cached = suggestionCache.get(cacheKey);
    if (cached) {
      setSuggestions(cached);
      setSuggestionsOpen(true);
      setSuggestionsLoading(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    const controller = new AbortController();
    setSuggestionsLoading(true);
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/tmdb/suggestions?query=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Não foi possível carregar sugestões.");
        const result = await response.json() as { suggestions?: TmdbSuggestion[] };
        const nextSuggestions = result.suggestions ?? [];
        suggestionCache.set(cacheKey, nextSuggestions);
        setSuggestions(nextSuggestions);
        setSuggestionsOpen(true);
        setActiveSuggestionIndex(-1);
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === "AbortError")) {
          setSuggestions([]);
          setSuggestionsOpen(false);
        }
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 600);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [answerInput, finished, historyExpanded]);

  function applyPayload(payload: GamePayload, historical = false) {
    setAttempts(payload.attemptsUsed ?? 0);
    setScore(payload.score ?? 0);
    setStatus(payload.status ?? "in_progress");
    setIsHistorical(historical);
    setScoreEligible(payload.scoreEligible ?? !historical);
    if (payload.challengeDate) setChallengeDate(payload.challengeDate);
    if (payload.images) setImages(payload.images);
    if (payload.clues) setClues(payload.clues);
    if (payload.guesses) setGuesses(payload.guesses);
    if (payload.answer) setRevealedAnswer(payload.answer);
    if (payload.fact !== undefined) setFact(payload.fact);
    setPosterUrl(payload.posterUrl ?? null);
    const unlocked = payload.unlockedCount ?? Math.max(payload.images?.length ?? 1, payload.clues?.length ?? 1);
    // After a win, start from the first image and let the player browse the full set.
    setSelectedIndex(payload.status === "won" ? 0 : Math.max(0, unlocked - 1));
  }

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    async function initialize() {
      try {
        // The history list is independent from the current challenge, so a temporary
        // history failure must not prevent the daily challenge from loading.
        try {
          const historyResponse = await fetch("/api/challenges/history");
          if (historyResponse.ok) {
            const history = await historyResponse.json() as ChallengeHistoryPayload;
            setPreviousChallenges(history.challenges ?? []);
            setHistoryCurrentDate(history.currentDate ?? "");
            setHistoryHasMore(history.hasMore ?? false);
            setHistoryCursor(history.nextCursor ?? null);
          }
        } catch (historyError) {
          console.warn("Could not load previous challenges:", historyError);
        }

        const historicalId = requestedChallengeId.current;
        if (historicalId) {
          const response = await fetch(`/api/challenges/${encodeURIComponent(historicalId)}/participation`, { method: "POST" });
          const participation = await readJson(response);
          applyPayload(participation, true);
          setMessage(participation.status === "won"
            ? "Você já concluiu este desafio anterior. Aproveite para rever todas as cenas!"
            : participation.status === "lost"
              ? "Você já utilizou suas cinco tentativas neste desafio anterior."
              : "Você está jogando um desafio anterior. Esta partida não gera pontos.");
        } else {
          const challengeResponse = await fetch("/api/challenge/current");
          const challenge = await readJson(challengeResponse);
          if (!challenge.id) throw new Error("O desafio de hoje não está disponível.");
          if (challenge.date) setChallengeDate(challenge.date);

          let participationResponse = await fetch("/api/participation");
          if (participationResponse.status === 404) {
            participationResponse = await fetch("/api/participation", { method: "POST" });
          }
          const participation = await readJson(participationResponse);
          applyPayload(participation, false);
          setMessage(participation.status === "won"
            ? "Você já concluiu o desafio de hoje. Parabéns!"
            : participation.status === "lost"
              ? "Você já utilizou suas cinco tentativas neste desafio."
              : "Sua partida está pronta. Boa sorte!");
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Não foi possível carregar o desafio.");
      } finally {
        setLoading(false);
      }
    }

    void initialize();
  }, []);

  async function loadMoreHistory() {
    if (!historyHasMore || !historyCursor || loadingMoreHistory) return;
    setLoadingMoreHistory(true);
    try {
      const response = await fetch(`/api/challenges/history?before=${encodeURIComponent(historyCursor)}`);
      const payload = await response.json() as ChallengeHistoryPayload;
      if (!response.ok) throw new Error("Não foi possível carregar mais desafios anteriores.");
      if (payload.currentDate) setHistoryCurrentDate(payload.currentDate);
      const nextItems = payload.challenges ?? [];
      setPreviousChallenges((current) => {
        const knownIds = new Set(current.map((item) => item.id));
        return [...current, ...nextItems.filter((item) => !knownIds.has(item.id))];
      });
      setHistoryHasMore(payload.hasMore ?? false);
      setHistoryCursor(payload.nextCursor ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar mais desafios.");
    } finally {
      setLoadingMoreHistory(false);
    }
  }

  function openPreviousChallenge(challengeId: string) {
    window.location.assign(`/?challenge=${encodeURIComponent(challengeId)}`);
  }

  function chooseSuggestion(suggestion: TmdbSuggestion) {
    if (suggestion.title !== answerInput) skipNextSuggestionQuery.current = true;
    setAnswerInput(suggestion.title);
    setSuggestions([]);
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
  }

  function handleAnswerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setSuggestionsOpen(false);
      setActiveSuggestionIndex(-1);
      return;
    }
    if (!suggestionsOpen || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSuggestionIndex((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSuggestionIndex((current) => current <= 0 ? suggestions.length - 1 : current - 1);
    } else if (event.key === "Enter" && activeSuggestionIndex >= 0) {
      event.preventDefault();
      chooseSuggestion(suggestions[activeSuggestionIndex]);
    }
  }

  async function submitGuess(event?: FormEvent<HTMLFormElement>, skipped = false) {
    event?.preventDefault();
    const guess = skipped ? "Tentativa pulada" : answerInput.trim();
    if ((!guess || (!skipped && !answerInput.trim())) || finished || submitting) return;

    setSubmitting(true);
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
    setError("");
    setMessage("");
    setFeedbackKind(null);
    try {
      const guessEndpoint = isHistorical && requestedChallengeId.current
        ? `/api/challenges/${encodeURIComponent(requestedChallengeId.current)}/guess`
        : "/api/guess";
      const response = await fetch(guessEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guess }),
      });
      const result = await readJson(response);
      const nextGuesses = result.guesses ?? [
        ...guesses,
        { guess_text: guess, is_correct: result.correct ? 1 : 0, attempt_number: result.attemptsUsed ?? attempts + 1 },
      ];
      setGuesses(nextGuesses);
      setAttempts(result.attemptsUsed ?? attempts + 1);
      setScore(result.score ?? 0);
      setScoreEligible(result.scoreEligible ?? !isHistorical);
      setStatus(result.status ?? "in_progress");
      setFeedbackKind(result.correct ? "success" : "failure");
      setAnswerInput("");

      if (result.images) setImages(result.images);
      if (result.clues) setClues(result.clues);

      // Only an incorrect answer unlocks a new image. On victory or defeat,
      // keep the player on the last image that was actually unlocked.
      if (result.correct === false && result.unlockedCount) {
        setSelectedIndex(result.unlockedCount - 1);
        setImageReveal(true);
      }

      if (result.status === "won") {
        setRevealedAnswer(result.answer ?? "");
        setFact(result.fact ?? null);
        setPosterUrl(result.posterUrl ?? null);
        setMessage("Você acertou! Mandou muito bem.");
      } else if (result.status === "lost") {
        setRevealedAnswer(result.answer ?? "");
        setFact(result.fact ?? null);
        setPosterUrl(result.posterUrl ?? null);
        setMessage("Suas tentativas acabaram. Confira o filme de hoje:");
      } else if (result.correct === false) {
        setMessage(isHistorical
          ? "Não foi dessa vez! Uma nova imagem e uma nova pista foram liberadas."
          : "Não foi dessa vez! Uma nova imagem e uma nova pista foram liberadas.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar sua resposta.");
    } finally {
      setSubmitting(false);
    }
  }

  async function createStoryImage(): Promise<Blob> {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a imagem.");
    const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
    bg.addColorStop(0, "#211017"); bg.addColorStop(.5, "#100f13"); bg.addColorStop(1, "#08090c");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1920);
    const glow = ctx.createRadialGradient(540, 560, 10, 540, 560, 700);
    glow.addColorStop(0, "rgba(150,48,74,.3)"); glow.addColorStop(1, "rgba(150,48,74,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, 1300);
    ctx.strokeStyle = "rgba(213,177,112,.5)"; ctx.lineWidth = 2; ctx.strokeRect(58, 58, 964, 1804);
    ctx.strokeStyle = "rgba(213,177,112,.16)"; ctx.strokeRect(78, 78, 924, 1764);
    ctx.textAlign = "center";
    ctx.fillStyle = "#d8b77c"; ctx.font = "600 30px Arial"; ctx.fillText("MOVIE CHALLENGE", 540, 270);
    ctx.fillStyle = "#f3e9d7"; ctx.font = "700 68px Arial"; ctx.fillText(won ? "DESAFIO CONCLUÍDO" : "FIM DE JOGO", 540, 650);
    ctx.fillStyle = "#c9bda9"; ctx.font = "400 34px Arial"; ctx.fillText(won ? "Consegui descobrir o filme!" : "Hoje o filme me venceu.", 540, 730);
    ctx.fillStyle = "rgba(255,255,255,.045)"; ctx.beginPath(); ctx.roundRect(150, 850, 780, 420, 34); ctx.fill();
    ctx.strokeStyle = "rgba(213,177,112,.45)"; ctx.strokeRect(150, 850, 780, 420);
    ctx.fillStyle = "#d8b77c"; ctx.font = "600 30px Arial"; ctx.fillText("MINHA PONTUAÇÃO", 540, 960);
    ctx.fillStyle = "#f1d69c"; ctx.font = "700 150px Arial"; ctx.fillText(String(scoreEligible ? score : 0), 540, 1135);
    ctx.fillStyle = "#d8b77c"; ctx.font = "600 34px Arial"; ctx.fillText("PONTOS", 540, 1200);
    ctx.fillStyle = "#e9dfd3"; ctx.font = "500 32px Arial"; ctx.fillText(`${attempts} de 5 tentativas utilizadas`, 540, 1390);
    ctx.fillStyle = "#c9bda9"; ctx.font = "400 30px Arial"; ctx.fillText("Você consegue descobrir o filme do dia?", 540, 1530);
    ctx.fillStyle = "#d8b77c"; ctx.font = "600 27px Arial"; ctx.fillText("DESAFIE SEUS AMIGOS", 540, 1660);
    ctx.fillStyle = "rgba(233,223,211,.65)"; ctx.font = "400 23px Arial"; ctx.fillText(window.location.host, 540, 1760);
    return new Promise((resolve, reject) => ctx.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem.")), "image/png"));
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function downloadStoryImage() {
    setSharing(true);
    try {
      const blob = await createStoryImage();
      downloadBlob(blob, "movie-challenge-story.png");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar a imagem.");
    } finally { setSharing(false); }
  }

  async function shareOnWhatsApp() {
    setSharing(true);

    // Use Unicode escapes so the emojis remain intact regardless of editor encoding.
    const resultText = won
      ? `\u{1F3AC} Acabei de completar o Movie Challenge!\n\n\u{1F3C6} Consegui ${scoreEligible ? score : 0} pontos em ${attempts} ${attempts === 1 ? "tentativa" : "tentativas"}!\n\nSerá que você consegue descobrir o filme de hoje?\n\n\u{1F37F} Jogue também: ${window.location.origin}`
      : `\u{1F3AC} Acabei de jogar o Movie Challenge!\n\nHoje o filme me venceu, mas será que você consegue descobrir?\n\n\u{1F37F} Jogue também: ${window.location.origin}`;

    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(resultText)}`;
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    try {
      // Only mobile browsers with file-sharing support attempt to share the
      // spoiler-free image. Desktop always shares text and link only.
      if (isMobileDevice && navigator.share && navigator.canShare) {
        const blob = await createStoryImage();
        const file = new File([blob], "movie-challenge-resultado.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "Minha conquista no Movie Challenge",
            text: resultText,
          });
          return;
        }
      }

      // Desktop: open WhatsApp with text/link only. No image generation,
      // no file download, and no temporary/blank browser tab.
      const whatsappWindow = window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      if (whatsappWindow) {
      } else {
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") {
        return;
      }
      setError(cause instanceof Error ? cause.message : "Não foi possível preparar o compartilhamento.");
    } finally {
      setSharing(false);
    }
  }

  function selectImage(index: number) {
    if (index >= 0 && index < unlockedCount) setSelectedIndex(index);
  }

  return (
    <main className="app-shell cinematic-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Movie Challenge início">
          <span className="brand-mark" aria-hidden="true">
            <svg width="22" height="18" viewBox="0 0 22 18" fill="none">
              <rect x="1" y="1" width="20" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M5 1v16M17 1v16" stroke="currentColor" strokeWidth="1.5" />
              <path d="M2.5 5h1M2.5 9h1M2.5 13h1M18.5 5h1M18.5 9h1M18.5 13h1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M9.5 6.2v5.6L14 9z" fill="currentColor" />
            </svg>
          </span>
          <span>MOVIE<span className="brand-accent">CHALLENGE</span></span>
        </a>
        <div className="top-actions">
          <span className="daily-label">
            <span className="live-dot" /> {isHistorical ? "MODO REVISITA" : "DESAFIO DIÁRIO"}
          </span>
          <button className="icon-button" onClick={() => setShowRules(true)} aria-label="Como jogar" title="Como jogar">
            <HelpCircle size={19} />
          </button>
        </div>
      </header>

      <section className="intro cinematic-intro">
        <span className="eyebrow eyebrow-ruled">UMA EXPERIÊNCIA DE CINEMA</span>
        <h1>Qual é o <em>filme?</em></h1>
        <p>Uma história, cinco chances e um filme para descobrir.</p>
      </section>

      {isHistorical && challengeDate && (
        <div className="historical-mode-banner">
          <div className="historical-mode-copy">
            <History size={17} />
            <span>Você está revisitando o desafio de <strong>{formatChallengeDate(challengeDate)}</strong>. Esta partida não gera pontos.</span>
          </div>
          <button className="history-back-button" onClick={() => window.location.assign("/")}>
            <ArrowLeft size={15} /> Voltar ao desafio atual
          </button>
        </div>
      )}

      <section className="game-card cinematic-card">
        <div className="game-card-top">
          <div>
            <span className="eyebrow">{isHistorical ? (challengeDate ? `DESAFIO ANTERIOR · ${formatChallengeDate(challengeDate)}` : "DESAFIO ANTERIOR") : "DESAFIO DE HOJE"}</span>
            <h2>Observe a imagem e descubra</h2>
          </div>
          <span className={`attempt-counter ${finished ? "completed" : ""}`}>
            {attempts} de 5 tentativas{!finished && !isHistorical && scoreEligible && <span className="attempt-counter-points"> · próximo acerto: {nextScore} pts</span>}
          </span>
        </div>

        {loading ? (
          <div className="game-state"><LoaderCircle className="spin" size={28} /><strong>Preparando seu desafio...</strong><span>Conectando ao servidor</span></div>
        ) : error && images.length === 0 ? (
          <div className="game-state error-state"><AlertCircle size={28} /><strong>Não foi possível carregar o desafio</strong><span>{error}</span><button className="primary-button" onClick={() => window.location.reload()}>Tentar novamente</button></div>
        ) : (
          <>
            <div className={`movie-frame server-frame ${imageReveal ? "image-revealing" : ""}`}>
              <div className="frame-grain" />
              <div className="frame-topline"><span>MOVIE CHALLENGE</span><span>IMAGEM {String(selectedIndex + 1).padStart(2, "0")}</span></div>
              {activeImage ? (
                <img key={`${selectedIndex}-${activeImage.image}`} className="server-image" src={activeImage.image} alt={`Imagem ${selectedIndex + 1} do desafio`} />
              ) : (
                <div className="frame-art"><div className="frame-silhouette"><Clapperboard size={54} strokeWidth={1.1} /></div></div>
              )}
              {imageReveal && <div className="image-reveal-label" role="status" aria-live="polite">
                <Sparkles size={15} /> NOVA CENA REVELADA
              </div>}
              <div className="image-navigation">
                <button className="image-arrow" onClick={() => selectImage(selectedIndex - 1)} disabled={selectedIndex === 0} aria-label="Imagem anterior"><ArrowLeft size={18} /></button>
                <span>{selectedIndex + 1} <i>/</i> {unlockedCount}</span>
                <button className="image-arrow" onClick={() => selectImage(selectedIndex + 1)} disabled={selectedIndex >= unlockedCount - 1} aria-label="Próxima imagem"><ArrowRight size={18} /></button>
              </div>
            </div>

            <div className="image-picker" aria-label="Imagens desbloqueadas">
              {Array.from({ length: 5 }).map((_, index) => (
                <button key={index} className={`image-dot ${index < unlockedCount ? "unlocked" : "locked"} ${selectedIndex === index ? "selected" : ""}`}
                  onClick={() => selectImage(index)} disabled={index >= unlockedCount}
                  aria-label={index < unlockedCount ? `Ver imagem ${index + 1}` : `Imagem ${index + 1} bloqueada`}>
                  {index < unlockedCount ? String(index + 1).padStart(2, "0") : <span>•</span>}
                </button>
              ))}
              <span className="image-picker-hint">{unlockedCount === 1 ? "Uma imagem liberada" : `${unlockedCount} imagens liberadas`}</span>
            </div>

            <div className="clue-card cinematic-clue" key={`clue-${selectedIndex}`}>
              <div className="clue-heading">
                <span className="clue-icon" aria-hidden="true">“</span>
                <div><small>PISTA {String(selectedIndex + 1).padStart(2, "0")}</small><strong>Uma informação sobre o filme</strong></div>
              </div>
              <p>{activeClue?.text ?? "A próxima pista será liberada após um palpite incorreto."}</p>
            </div>

            <div className={`attempt-progress ${feedbackKind ? `attempt-progress-${feedbackKind}` : ""}`} role="progressbar"
              aria-label="Tentativas utilizadas" aria-valuemin={0} aria-valuemax={5} aria-valuenow={attempts}>
              {Array.from({ length: 5 }).map((_, index) => <span key={index} className={`${index < attempts ? "used" : ""} ${index === attempts - 1 && feedbackKind ? `last-${feedbackKind}` : ""}`} />)}
              <small>{5 - attempts} {(5 - attempts) === 1 ? "tentativa restante" : "tentativas restantes"}</small>
            </div>
            {!finished && !isHistorical && scoreEligible && <div className="next-score-note" aria-live="polite">
              <Sparkles size={15} /><span>Se acertar agora, você conquista</span><strong>{nextScore} pontos</strong>
            </div>}

            {!finished ? (
              <form className="guess-form" onSubmit={submitGuess}>
                <label htmlFor="movie-answer">Sua resposta</label>
                <div className="guess-input-wrap">
                  <div className="input-row">
                    <Search size={19} />
                    <input id="movie-answer" value={answerInput}
                      onChange={(event) => {
                        setHistoryExpanded(false);
                        setAnswerInput(event.target.value);
                        setSuggestions([]);
                        setSuggestionsOpen(true);
                        setActiveSuggestionIndex(-1);
                      }}
                      onFocus={() => {
                        setHistoryExpanded(false);
                        if (suggestions.length > 0) setSuggestionsOpen(true);
                      }}
                      onKeyDown={handleAnswerKeyDown}
                      placeholder="Digite o nome do filme..." disabled={submitting}
                      autoComplete="off" maxLength={100} role="combobox"
                      aria-autocomplete="list" aria-expanded={suggestionsOpen}
                      aria-controls="movie-title-suggestions" />
                    <button type="submit" disabled={!answerInput.trim() || submitting}>
                      {submitting ? <><LoaderCircle className="spin" size={16} /> Analisando...</> : <>Enviar resposta <ArrowRight size={17} /></>}
                    </button>
                  </div>
                  <div className="skip-attempt-wrap">
                    <button type="button" className="skip-attempt-button" onClick={() => void submitGuess(undefined, true)} disabled={submitting || finished}>
                      Pular tentativa <ArrowRight size={14} />
                    </button>
                  </div>
                  {suggestionsOpen && (suggestionsLoading || suggestions.length > 0) && (
                    <div className="movie-suggestions" id="movie-title-suggestions" role="listbox" aria-label="Sugestões de filmes">
                      {suggestionsLoading && <div className="suggestions-status">Buscando filmes...</div>}
                      {suggestions.map((suggestion, index) => (
                        <button key={`${suggestion.title}-${suggestion.releaseYear ?? "unknown"}`}
                          type="button" role="option" aria-selected={activeSuggestionIndex === index}
                          className={`movie-suggestion ${activeSuggestionIndex === index ? "active" : ""}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => chooseSuggestion(suggestion)}>
                          <span>{suggestion.title}</span>
                          {suggestion.releaseYear && <small>{suggestion.releaseYear}</small>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </form>
            ) : (
              <div className={`feedback cinematic-feedback finished-feedback ${won ? "success" : "failure"}`}>
                {won ? <Check className="feedback-icon" size={20} /> : <AlertCircle className="feedback-icon" size={20} />}
                <span>{message}</span>
                {revealedAnswer && <strong>{revealedAnswer}</strong>}
              </div>
            )}

            {message && !finished && <div className={`feedback cinematic-feedback ${feedbackKind ?? ""}`} key={`feedback-${attempts}`} role="status" aria-live="polite">
              {feedbackKind === "success" ? <Check className="feedback-icon" size={18} /> : feedbackKind === "failure" ? <X className="feedback-icon" size={18} /> : <Sparkles className="feedback-icon" size={17} />}
              <span>{message}</span>
            </div>}
            {error && <div className="feedback failure">{error}</div>}

            {guesses.length > 0 && <div className="guess-history">
              <h3>Suas tentativas</h3>
              {guesses.map((guess, index) => <div className={`guess-row ${guess.is_correct ? "right" : "wrong"}`} key={`${guess.attempt_number}-${index}`}>
                <span>{guess.attempt_number}</span><strong>{guess.guess_text}</strong>{guess.is_correct ? <Check size={17} /> : <X size={17} />}
              </div>)}
            </div>}

            {finished && <div className={`result-panel cinematic-result cinematic-result-card ${won ? "result-won" : "result-lost"}`}>
              <div className="result-heading">
                <span className="result-trophy"><Trophy size={21} /></span>
                <div><span className="result-eyebrow">{isHistorical ? "DESAFIO ANTERIOR CONCLUÍDO" : won ? "CONQUISTA DESBLOQUEADA" : "DESAFIO FINALIZADO"}</span><strong className="result-title">{won ? "Você descobriu o filme!" : "Fim de jogo. Até a próxima!"}</strong></div>
                <span className="result-status-mark">{won ? <Check size={18} /> : <Clapperboard size={18} />}</span>
              </div>
              <div className="result-main">
                {posterUrl && <img className="result-poster" src={posterUrl} alt={`Pôster de ${revealedAnswer}`} loading="lazy" />}
                <div className="result-details">
                  <span className="result-film-label">O FILME ERA</span><h3>{revealedAnswer || "Desafio concluído"}</h3>
                  <span className="result-film-year">Sua jornada no desafio de hoje</span>
                  {isHistorical ? <p className="historical-no-score">Este desafio anterior não contabiliza pontos.</p> : <div className="result-score-summary"><span>{won ? "Sua pontuação" : "Pontuação final"}</span><strong>{scoreEligible ? score : 0} <small>pts</small></strong></div>}
                  <span className="result-attempts">{attempts} de 5 tentativas utilizadas</span>
                </div>
              </div>
              {fact && <div className="result-fact-box"><span>VOCÊ SABIA?</span><p>{fact}</p></div>}
              {!isHistorical && <div className="result-actions"><button className="result-share-button" onClick={() => setShareOpen(true)}><Share2 size={17} /> Compartilhar resultado</button></div>}
            </div>}
          </>
        )}
      </section>

      {visiblePreviousChallenges.length > 0 && (
        <section className="previous-challenges" aria-label="Desafios anteriores">
          <button className="previous-challenges-toggle" onClick={() => {
              setSuggestionsOpen(false);
              setActiveSuggestionIndex(-1);
              setHistoryExpanded((expanded) => !expanded);
            }}
            aria-expanded={historyExpanded}>
            <span className="previous-challenges-icon"><History size={18} /></span>
            <span className="previous-challenges-copy">
              <strong>Desafios anteriores</strong>
              <small>Reviva os filmes dos dias anteriores</small>
            </span>
            <span className="previous-challenges-count">{visiblePreviousChallenges.length}{historyHasMore ? "+" : ""}</span>
            <ChevronDown className={historyExpanded ? "history-chevron expanded" : "history-chevron"} size={19} />
          </button>
          {historyExpanded && (
            <div className="previous-challenges-list">
              {visiblePreviousChallenges.map((challenge) => (
                <button className="previous-challenge-item" key={challenge.id}
                  onClick={() => openPreviousChallenge(challenge.id)}>
                  <span className="previous-challenge-date">
                    <strong>{getChallengeDateLabel(
                      challenge.localDate,
                      historyCurrentDate || new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
                    )}</strong>
                    <small>{formatChallengeDate(challenge.localDate)}</small>
                  </span>
                  <span className="previous-challenge-open">Jogar novamente <ArrowRight size={15} /></span>
                </button>
              ))}
              {historyHasMore && (
                <button className="previous-challenges-more" onClick={() => void loadMoreHistory()} disabled={loadingMoreHistory}>
                  {loadingMoreHistory ? <><LoaderCircle className="spin" size={15} /> Carregando...</> : "Carregar desafios mais antigos"}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      <footer className="footer">
        <span>MOVIE CHALLENGE <b>© 2026</b></span>
        <span>FEITO PARA QUEM AMA CINEMA <Clapperboard className="footer-star" size={12} strokeWidth={1.8} aria-hidden="true" /></span>
      </footer>

      {shareOpen && <div className="modal-backdrop share-backdrop" onClick={() => setShareOpen(false)}>
        <section className="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={(event) => event.stopPropagation()}>
          <button className="modal-close" onClick={() => setShareOpen(false)} aria-label="Fechar"><X size={18} /></button>
          <span className="eyebrow"><Share2 size={15} /> SUA CONQUISTA</span>
          <h2 id="share-title">Compartilhe o resultado</h2>
          <p className="share-description">Escolha como mostrar sua conquista. A arte dos Stories não revela o nome nem a capa do filme.</p>
          <div className="story-preview"><span className="story-preview-brand">MOVIE CHALLENGE</span><strong>{won ? "DESAFIO CONCLUÍDO" : "FIM DE JOGO"}</strong><span className="story-preview-score">{scoreEligible ? score : 0}<small> PTS</small></span><span>{attempts} de 5 tentativas</span><b>Você consegue descobrir o filme do dia?</b></div>
          <button className="share-option whatsapp-option" onClick={() => void shareOnWhatsApp()} disabled={sharing}>{sharing ? <LoaderCircle size={18} /> : <MessageCircle size={18} />}{sharing ? "Preparando mensagem..." : "Compartilhar no WhatsApp"}</button>
          <button className="share-option story-option" onClick={() => void downloadStoryImage()} disabled={sharing}>{sharing ? <LoaderCircle size={18} /> : <Instagram size={18} />}{sharing ? "Preparando imagem..." : "Salvar imagem para Stories"}{!sharing && <Download size={16} />}</button>
          <p className="share-footnote">A imagem compartilhada é livre de spoilers: não contém capa, título ou imagens do filme.</p>
        </section>
      </div>}
      {showRules && <div className="modal-backdrop" onClick={() => setShowRules(false)}>
        <div className="rules-modal" onClick={(event) => event.stopPropagation()}>
          <button className="modal-close" onClick={() => setShowRules(false)} aria-label="Fechar"><X size={18} /></button>
          <span className="eyebrow"><HelpCircle size={14} /> COMO JOGAR</span>
          <h2>É simples assim.</h2>
          {isHistorical && <p className="historical-rules-note">Você está revisitando um desafio anterior. As tentativas ficam salvas, mas esta partida não gera pontos.</p>}
          <ol>
            <li>Observe a imagem e leia a pista.</li>
            <li>Digite seu palpite. Você tem cinco tentativas.</li>
            <li>A cada erro, uma nova imagem e uma nova pista são liberadas.</li>
            <li>Use as setas ou os números para rever qualquer imagem já liberada. Isso não gasta tentativas!</li>
          </ol>
          {!isHistorical && <div className="rules-points"><span>1ª tentativa <b>100 pontos</b></span><span>2ª tentativa <b>80 pontos</b></span><span>3ª tentativa <b>60 pontos</b></span><span>4ª tentativa <b>40 pontos</b></span><span>5ª tentativa <b>20 pontos</b></span></div>}
          <button className="primary-button" onClick={() => setShowRules(false)}>Entendi, vamos jogar <ArrowRight size={16} /></button>
        </div>
      </div>}
    </main>
  );
}

export default App;
