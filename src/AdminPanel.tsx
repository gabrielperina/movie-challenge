import { useCallback, useState, type FormEvent } from "react";
import { ArrowLeft, Check, Clapperboard, Film, KeyRound, LoaderCircle, Plus, RefreshCw, Search, ShieldCheck, Download, CheckCircle2, X, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import "./catalog-filters.css";

type MovieSummary = {
  id: string; display_title: string; original_title: string; release_year: number | null;
  difficulty: string | null; validation_status: string; alias_count: number;
  approved_image_count: number; approved_clue_count: number; approved_fact_count: number;
};
type CatalogStats = { totalMovies: number; approvedMovies: number; draftMovies: number; pendingCandidates: number; pendingContentItems: number };
type MovieDetail = {
  movie: { id: string; tmdb_id?: number | null; display_title: string; original_title: string; release_year: number | null; validation_status: string };
  aliases: Array<{ id: string; alias: string }>;
  images: Array<{ id: string; position: number; image_reference: string; source_name?: string | null; source_asset_id?: string | null; attribution_text?: string | null; validation_status: string }>;
  clues: Array<{ id: string; position: number; clue_text: string; validation_status: string }>;
  facts: Array<{ id: string; fact_text: string; source_title: string; source_url: string; validation_status: string }>;
};

type TmdbResult = { tmdbId: number; title: string; originalTitle: string; releaseYear: number | null; overview: string; popularity: number | null; voteAverage: number | null; voteCount: number | null; posterPath: string | null; sourceUrl: string };
type TmdbCandidate = { id: string; external_id: string; original_title: string; display_title: string | null; release_year: number | null; overview: string | null; popularity_score: number | null; vote_average: number | null; vote_count: number | null; source_url: string; status: string; rejection_reason?: string | null };
type TmdbBackdrop = { filePath: string; imageUrl: string; width: number | null; height: number | null; aspectRatio: number | null; voteAverage: number | null; voteCount: number | null; sourceUrl: string };
type SelectedTmdbBackdrop = TmdbBackdrop & { position: number };
const emptyStats: CatalogStats = { totalMovies: 0, approvedMovies: 0, draftMovies: 0, pendingCandidates: 0, pendingContentItems: 0 };

function firstAvailablePosition(positions: number[]) {
  const occupied = new Set(positions);
  return [1, 2, 3, 4, 5].find(position => !occupied.has(position)) ?? 1;
}

function normalizeDuplicateKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export default function AdminPanel() {
  const [token, setToken] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stats, setStats] = useState(emptyStats);
  const [movies, setMovies] = useState<MovieSummary[]>([]);
  const [movieSearch, setMovieSearch] = useState("");
  const [movieStatusFilter, setMovieStatusFilter] = useState("all");
  const [movieReadinessFilter, setMovieReadinessFilter] = useState("all");
  const [moviePage, setMoviePage] = useState(1);
  const [moviePageSize, setMoviePageSize] = useState(10);
  const [movieSort, setMovieSort] = useState("updated");
  const [selected, setSelected] = useState<MovieDetail | null>(null);
  const [editingImageId, setEditingImageId] = useState<string | null>(null);
  const [editingClueId, setEditingClueId] = useState<string | null>(null);
  const [editingFactId, setEditingFactId] = useState<string | null>(null);
  const [editClueForm, setEditClueForm] = useState({ clueText: "", position: "1" });
  const [editFactForm, setEditFactForm] = useState({ factText: "", sourceTitle: "", sourceUrl: "" });
  const [editImageForm, setEditImageForm] = useState({ imageReference: "", position: "1", sourceName: "Manual", sourceAssetId: "", attributionText: "" });
  const [tmdbQuery, setTmdbQuery] = useState("");
  const [tmdbResults, setTmdbResults] = useState<TmdbResult[]>([]);
  const [tmdbCandidates, setTmdbCandidates] = useState<TmdbCandidate[]>([]);
  const [tmdbCandidateStatus, setTmdbCandidateStatus] = useState("pending");
  const [tmdbMessage, setTmdbMessage] = useState("");
  const [tmdbBackdrops, setTmdbBackdrops] = useState<TmdbBackdrop[]>([]);
  const [selectedTmdbBackdrop, setSelectedTmdbBackdrop] = useState<TmdbBackdrop | null>(null);
  const [selectedTmdbBackdrops, setSelectedTmdbBackdrops] = useState<SelectedTmdbBackdrop[]>([]);
  const [showChallengePreview, setShowChallengePreview] = useState(false);
  const [previewPosition, setPreviewPosition] = useState(1);
  const [previewAnswer, setPreviewAnswer] = useState(false);
  const [tmdbImageMessage, setTmdbImageMessage] = useState("");
  const [form, setForm] = useState({ originalTitle: "", displayTitle: "", releaseYear: "", overview: "", director: "", difficulty: "medium" });
  const [itemForm, setItemForm] = useState({ alias: "", locale: "pt-BR", imageReference: "", imagePosition: "1", imageSourceName: "Manual", imageSourceAssetId: "", imageAttributionText: "Verificar direitos e atribuição antes de usar publicamente.", clueText: "", cluePosition: "1", factText: "", sourceTitle: "", sourceUrl: "" });

  const api = useCallback(async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json() as Record<string, any>;
    if (!response.ok) throw new Error(payload.error || `Erro HTTP ${response.status}`);
    return payload;
  }, [token]);

  const refresh = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const [overview, list] = await Promise.all([api("/api/admin/catalog"), api("/api/admin/movies")]);
      setStats(overview.stats ?? emptyStats);
      setMovies(list.movies ?? []);
      setAuthenticated(true);
      void refreshTmdbCandidates();
    } catch (cause) {
      setAuthenticated(false);
      setError(cause instanceof Error ? cause.message : "Não foi possível acessar o catálogo.");
    } finally { setBusy(false); }
  }, [api]);

  async function openMovie(id: string) {
    setBusy(true); setError(""); setNotice("");
    setSelectedTmdbBackdrop(null);
    setSelectedTmdbBackdrops([]);
    setShowChallengePreview(false);
    setPreviewPosition(1);
    setPreviewAnswer(false);
    setTmdbBackdrops([]);
    setTmdbImageMessage("");
    setItemForm(current => ({ ...current, imageReference: "", imageSourceName: "Manual", imageSourceAssetId: "", imageAttributionText: "Verificar direitos e atribuição antes de usar publicamente." }));
    try {
      const movieDetail = await api(`/api/admin/movies/${encodeURIComponent(id)}`) as unknown as MovieDetail;
      setSelected(movieDetail);
      setItemForm(current => ({
        ...current,
        imagePosition: String(firstAvailablePosition(movieDetail.images.map(image => image.position))),
        cluePosition: String(firstAvailablePosition(movieDetail.clues.map(clue => clue.position))),
      }));
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao carregar filme."); }
    finally { setBusy(false); }
  }

  async function createMovie(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const result = await api("/api/admin/movies", "POST", { ...form, releaseYear: form.releaseYear || null });
      setNotice("Filme cadastrado como rascunho. Agora adicione aliases, imagens, dicas e curiosidade.");
      setForm({ originalTitle: "", displayTitle: "", releaseYear: "", overview: "", director: "", difficulty: "medium" });
      await refresh(); await openMovie(result.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível cadastrar o filme."); }
    finally { setBusy(false); }
  }

  async function addItem(kind: "aliases" | "images" | "clues" | "facts", event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;

    const imagesToCreate = kind === "images"
      ? selectedTmdbBackdrops.length > 0
        ? selectedTmdbBackdrops
        : [{
            imageReference: itemForm.imageReference,
            position: Number(itemForm.imagePosition),
            sourceName: itemForm.imageSourceName,
            sourceAssetId: itemForm.imageSourceAssetId,
            attributionText: itemForm.imageAttributionText,
          }]
      : [];

    if (kind === "images") {
      const occupiedPositions = new Set(selected.images.map(image => image.position));
      const occupiedReferences = new Set(selected.images.map(image => image.image_reference.trim().replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase()));
      const newPositions = new Set<number>();
      const newReferences = new Set<string>();

      for (const image of imagesToCreate) {
        const position = Number(image.position);
        const imageReference = String("imageReference" in image ? image.imageReference : image.imageUrl).trim();
        const imageKey = imageReference.replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase();
        if (!imageReference || !Number.isInteger(position) || position < 1 || position > 5) {
          setError("Cada imagem precisa ter uma referência válida e uma posição entre 1 e 5."); return;
        }
        if (occupiedPositions.has(position) || newPositions.has(position)) {
          setError(`A posição ${position} já está ocupada ou foi selecionada mais de uma vez. Ajuste a ordem das imagens.`); return;
        }
        if (occupiedReferences.has(imageKey) || newReferences.has(imageKey)) {
          setError("Uma das imagens selecionadas já está cadastrada neste filme ou foi selecionada mais de uma vez."); return;
        }
        occupiedPositions.add(position);
        newPositions.add(position);
        newReferences.add(imageKey);
      }
    }

    if (kind === "clues") {
      const position = Number(itemForm.cluePosition);
      const duplicatePosition = selected.clues.some(clue => clue.position === position);
      const clueKey = normalizeDuplicateKey(itemForm.clueText);
      const duplicateClue = selected.clues.some(clue => normalizeDuplicateKey(clue.clue_text) === clueKey);
      if (duplicatePosition) { setError(`A posição ${position} já possui uma dica cadastrada. Escolha uma posição vazia.`); return; }
      if (duplicateClue) { setError("Esta dica já está cadastrada neste filme (mesmo texto, ignorando acentos e maiúsculas)."); return; }
    }

    setBusy(true); setError(""); setNotice("");
    let body: Record<string, unknown>;
    if (kind === "aliases") body = { alias: itemForm.alias, locale: itemForm.locale };
    else if (kind === "images") {
      if (selectedTmdbBackdrops.length > 0) {
        body = {
          images: selectedTmdbBackdrops.map(image => ({
            imageReference: image.imageUrl,
            position: image.position,
            sourceName: "TMDB",
            sourceAssetId: image.filePath,
            attributionText: "Image source: TMDB. Review applicable attribution and image usage terms before public use.",
          })),
        };
      } else {
        body = { imageReference: itemForm.imageReference, position: Number(itemForm.imagePosition), sourceName: itemForm.imageSourceName, sourceAssetId: itemForm.imageSourceAssetId || null, attributionText: itemForm.imageAttributionText };
      }
    }
    else if (kind === "clues") body = { clueText: itemForm.clueText, position: Number(itemForm.cluePosition) };
    else body = { factText: itemForm.factText, sourceTitle: itemForm.sourceTitle, sourceUrl: itemForm.sourceUrl };

    try {
      const movieId = selected.movie.id;
      await api(`/api/admin/movies/${encodeURIComponent(movieId)}/${kind}`, "POST", body);
      const movieDetail = await api(`/api/admin/movies/${encodeURIComponent(movieId)}`) as unknown as MovieDetail;
      setSelected(movieDetail);

      if (kind === "images") {
        setSelectedTmdbBackdrops([]);
        setSelectedTmdbBackdrop(null);
        setItemForm(current => ({
          ...current,
          imageReference: "",
          imagePosition: String(firstAvailablePosition(movieDetail.images.map(image => image.position))),
          imageSourceName: "Manual",
          imageSourceAssetId: "",
          imageAttributionText: "Verificar direitos e atribuição antes de usar publicamente.",
        }));
        setNotice(`${imagesToCreate.length} ${imagesToCreate.length === 1 ? "imagem adicionada" : "imagens adicionadas"} como pendente(s). A galeria TMDB continua disponível para selecionar outras cenas.`);
      } else if (kind === "clues") {
        setItemForm(current => ({
          ...current,
          clueText: "",
          cluePosition: String(firstAvailablePosition(movieDetail.clues.map(clue => clue.position))),
        }));
        setNotice("Dica adicionada como pendente de validação. O campo foi limpo para a próxima dica.");
      } else {
        setNotice("Conteúdo adicionado como pendente de validação.");
      }
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível adicionar o conteúdo."); }
    finally { setBusy(false); }
  }

  async function linkTmdbToSelected(tmdbId: number, title: string) {
    if (!selected) return;
    const confirmed = window.confirm(`Vincular “${title}” (TMDB #${tmdbId}) ao filme “${selected.movie.display_title}”?\n\nIsso habilita a galeria oficial de cenas TMDB para corrigir as imagens deste registro. Não cria outro filme nem altera o título cadastrado.`);
    if (!confirmed) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/tmdb`, "POST", { tmdbId });
      await openMovie(selected.movie.id);
      setNotice(`Filme vinculado à TMDB #${tmdbId}. Agora clique em “Buscar cenas na TMDB” para substituir as imagens de teste.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível vincular o filme à TMDB."); }
    finally { setBusy(false); }
  }

  async function loadTmdbBackdrops() {
    if (!selected?.movie.tmdb_id) {
      setTmdbImageMessage("Este filme não tem um TMDB ID vinculado. Imagens TMDB disponíveis para filmes importados pela integração.");
      return;
    }
    setBusy(true); setError(""); setTmdbImageMessage(""); setTmdbBackdrops([]); setSelectedTmdbBackdrop(null);
    try {
      const result = await api(`/api/admin/tmdb/movies/${selected.movie.tmdb_id}/images`);
      setTmdbBackdrops(result.backdrops ?? []);
      if (!(result.backdrops ?? []).length) setTmdbImageMessage("A TMDB não retornou backdrops para este filme.");
    } catch (cause) {
      setTmdbImageMessage(cause instanceof Error ? cause.message : "Não foi possível carregar as imagens TMDB.");
    } finally { setBusy(false); }
  }

  function chooseTmdbBackdrop(image: TmdbBackdrop) {
    if (editingImageId) {
      setSelectedTmdbBackdrop(image);
      setEditImageForm(current => ({ ...current, imageReference: image.imageUrl, sourceName: "TMDB", sourceAssetId: image.filePath, attributionText: "Image source: TMDB. Review applicable attribution and image usage terms before public use." }));
      setNotice("Imagem selecionada para substituir a cena em edição.");
      return;
    }

    setSelectedTmdbBackdrop(null);
    const alreadySelected = selectedTmdbBackdrops.some(selectedImage => selectedImage.filePath === image.filePath);
    if (alreadySelected) {
      setSelectedTmdbBackdrops(current => current.filter(selectedImage => selectedImage.filePath !== image.filePath));
      setNotice("Imagem removida da seleção.");
      return;
    }

    const occupiedPositions = [
      ...(selected?.images.map(existing => existing.position) ?? []),
      ...selectedTmdbBackdrops.map(selectedImage => selectedImage.position),
    ];
    const nextPosition = firstAvailablePosition(occupiedPositions);
    if (occupiedPositions.includes(nextPosition)) {
      setError("As cinco posições já estão ocupadas. Exclua ou substitua uma imagem antes de selecionar outra.");
      return;
    }
    setError("");
    setSelectedTmdbBackdrops(current => [...current, { ...image, position: nextPosition }]);
    setNotice("Imagem adicionada à seleção. A ordem pode ser ajustada antes de salvar todas juntas.");
  }

  function beginEditImage(image: MovieDetail["images"][number]) {
    setSelectedTmdbBackdrops([]);
    setEditingImageId(image.id);
    setEditImageForm({
      imageReference: image.image_reference,
      position: String(image.position),
      sourceName: image.source_name ?? "Manual",
      sourceAssetId: image.source_asset_id ?? "",
      attributionText: image.attribution_text ?? "",
    });
    setSelectedTmdbBackdrop(null);
    setError(""); setNotice("");
  }

  async function saveImageEdit(imageId: string) {
    if (!selected) return;
    const position = Number(editImageForm.position);
    if (!editImageForm.imageReference.trim() || !Number.isInteger(position) || position < 1 || position > 5) {
      setError("Informe uma referência de imagem válida e uma posição entre 1 e 5."); return;
    }
    if (selected.images.some(image => image.id !== imageId && image.position === position)) {
      setError(`A posição ${position} já está ocupada por outra imagem deste filme.`); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/images/${encodeURIComponent(imageId)}`, "PUT", {
        imageReference: editImageForm.imageReference.trim(), position,
        sourceName: editImageForm.sourceName || "Manual",
        sourceAssetId: editImageForm.sourceAssetId || null,
        attributionText: editImageForm.attributionText || null,
      });
      setEditingImageId(null);
      setNotice("Imagem atualizada. Como a cena foi alterada, ela voltou para pendente de aprovação.");
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a imagem."); }
    finally { setBusy(false); }
  }

  async function deleteImage(image: MovieDetail["images"][number]) {
    if (!selected) return;
    const confirmed = window.confirm(`Excluir definitivamente a imagem da posição ${image.position} de “${selected.movie.display_title}”?\n\nA imagem será removida do catálogo. Se o filme estiver aprovado, será necessário cadastrar e aprovar uma substituta para completar a sequência.`);
    if (!confirmed) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/images/${encodeURIComponent(image.id)}`, "DELETE");
      setNotice(`Imagem da posição ${image.position} excluída.`);
      if (editingImageId === image.id) setEditingImageId(null);
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível excluir a imagem."); }
    finally { setBusy(false); }
  }

  function beginEditClue(clue: MovieDetail["clues"][number]) {
    setEditingClueId(clue.id);
    setEditClueForm({ clueText: clue.clue_text, position: String(clue.position) });
    setEditingFactId(null);
    setError(""); setNotice("");
  }

  async function saveClueEdit(clueId: string) {
    if (!selected) return;
    const position = Number(editClueForm.position);
    if (!editClueForm.clueText.trim() || !Number.isInteger(position) || position < 1 || position > 5) {
      setError("Informe o texto da dica e uma posição entre 1 e 5."); return;
    }
    if (selected.clues.some(clue => clue.id !== clueId && clue.position === position)) {
      setError(`A posição ${position} já está ocupada por outra dica.`); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/clues/${encodeURIComponent(clueId)}`, "PUT", { clueText: editClueForm.clueText.trim(), position });
      setEditingClueId(null);
      setNotice(result.changed ? "Dica atualizada e enviada novamente para aprovação." : "Nenhuma alteração foi necessária.");
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a dica."); }
    finally { setBusy(false); }
  }

  function beginEditFact(fact: MovieDetail["facts"][number]) {
    setEditingFactId(fact.id);
    setEditFactForm({ factText: fact.fact_text, sourceTitle: fact.source_title, sourceUrl: fact.source_url });
    setEditingClueId(null);
    setError(""); setNotice("");
  }

  async function saveFactEdit(factId: string) {
    if (!selected) return;
    if (!editFactForm.factText.trim() || !editFactForm.sourceTitle.trim() || !/^https:\/\//i.test(editFactForm.sourceUrl.trim())) {
      setError("Informe a curiosidade, o nome da fonte e uma URL HTTPS válida."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/facts/${encodeURIComponent(factId)}`, "PUT", {
        factText: editFactForm.factText.trim(), sourceTitle: editFactForm.sourceTitle.trim(), sourceUrl: editFactForm.sourceUrl.trim(),
      });
      setEditingFactId(null);
      setNotice(result.changed ? "Curiosidade atualizada e enviada novamente para aprovação." : "Nenhuma alteração foi necessária.");
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a curiosidade."); }
    finally { setBusy(false); }
  }

  async function deleteTextItem(kind: "clues" | "facts", item: MovieDetail["clues"][number] | MovieDetail["facts"][number]) {
    if (!selected) return;
    const label = kind === "clues" ? `dica da posição ${(item as MovieDetail["clues"][number]).position}` : "curiosidade";
    if (!window.confirm(`Excluir definitivamente esta ${label} de “${selected.movie.display_title}”?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/${kind}/${encodeURIComponent(item.id)}`, "DELETE");
      if (kind === "clues" && editingClueId === item.id) setEditingClueId(null);
      if (kind === "facts" && editingFactId === item.id) setEditingFactId(null);
      setNotice(`${kind === "clues" ? "Dica" : "Curiosidade"} excluída.`);
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível excluir o item."); }
    finally { setBusy(false); }
  }

  async function validateItem(kind: "image" | "clue" | "fact", id: string, status: "approved" | "rejected") {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/api/admin/catalog-items/validate", "POST", { kind, id, status });
      setNotice(status === "approved" ? "Item aprovado." : "Item rejeitado.");
      await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível validar o item."); }
    finally { setBusy(false); }
  }

  async function approveMovie() {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(selected.movie.id)}/approve`, "POST", {});
      setNotice("Filme aprovado para o catálogo."); await openMovie(selected.movie.id); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "O filme ainda não atende aos requisitos."); }
    finally { setBusy(false); }
  }


  async function refreshTmdbCandidates() {
    try {
      // Fetch all status groups so search results can detect already-saved/rejected candidates.
      const result = await api("/api/admin/tmdb/candidates?status=all");
      setTmdbCandidates(result.candidates ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar os candidatos TMDB.");
    }
  }

  async function reviewTmdbCandidate(candidateId: string, action: "reject" | "restore") {
    const candidate = tmdbCandidates.find(item => item.id === candidateId);
    if (!candidate) return;
    const title = candidate.display_title || candidate.original_title;
    const confirmation = action === "reject"
      ? `Rejeitar “${title}”? Ele ficará separado dos pendentes e não poderá ser importado até ser restaurado.`
      : `Restaurar “${title}” para a lista de candidatos pendentes?`;
    if (!window.confirm(confirmation)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api(`/api/admin/tmdb/candidates/${encodeURIComponent(candidateId)}/${action}`, "POST", {});
      setNotice(result.message || (action === "reject" ? "Candidato rejeitado." : "Candidato restaurado."));
      await refreshTmdbCandidates(); await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o candidato.");
      await refreshTmdbCandidates();
    } finally { setBusy(false); }
  }

  async function searchTmdb(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tmdbQuery.trim().length < 2) return;
    setBusy(true); setError(""); setTmdbMessage(""); setTmdbResults([]);
    try {
      const result = await api(`/api/admin/tmdb/search?query=${encodeURIComponent(tmdbQuery.trim())}`);
      setTmdbResults(result.results ?? []);
      if (!(result.results ?? []).length) setTmdbMessage("Nenhum filme encontrado para essa pesquisa.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao pesquisar na TMDB.");
    } finally { setBusy(false); }
  }

  async function saveTmdbCandidate(movie: TmdbResult) {
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/api/admin/tmdb/candidates", "POST", movie);
      setTmdbQuery("");
      setTmdbResults([]);
      setTmdbMessage("");
      setNotice(`“${movie.title}” salvo como candidato para revisão. A busca foi limpa.`);
      await refreshTmdbCandidates(); await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o candidato.");
    } finally { setBusy(false); }
  }

  async function importTmdbCandidate(candidateId: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api(`/api/admin/tmdb/candidates/${encodeURIComponent(candidateId)}/import`, "POST", {});
      setNotice(result.message || "Filme importado como rascunho.");
      await refreshTmdbCandidates(); await refresh(); await openMovie(result.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível importar o candidato.");
      await refreshTmdbCandidates();
    } finally { setBusy(false); }
  }

  async function deleteDraftMovie(movie: MovieSummary | MovieDetail["movie"]) {
    if (movie.validation_status !== "draft") {
      setError("Somente filmes em rascunho podem ser excluídos por este painel.");
      return;
    }
    const confirmed = window.confirm(`Excluir o draft “${movie.display_title}”?\n\nAliases, imagens, dicas e curiosidades deste rascunho também serão removidos. Esta ação não pode ser desfeita.`);
    if (!confirmed) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/admin/movies/${encodeURIComponent(movie.id)}`, "DELETE");
      setSelected(current => current?.movie.id === movie.id ? null : current);
      setNotice(`Draft “${movie.display_title}” excluído do catálogo.`);
      setMoviePage(1);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível excluir o draft.");
    } finally { setBusy(false); }
  }

  function signOut() { setAuthenticated(false); setToken(""); setSelected(null); setMovies([]); setStats(emptyStats); }

  const imagePositionOccupied = selected?.images.some(image => image.position === Number(itemForm.imagePosition)) ?? false;
  const imageReferenceRepeated = selected?.images.some(image => image.image_reference.trim().replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase() === itemForm.imageReference.trim().replace(/\\/g, "/").replace(/\s+/g, "").toLowerCase()) ?? false;
  const cluePositionOccupied = selected?.clues.some(clue => clue.position === Number(itemForm.cluePosition)) ?? false;
  const clueTextRepeated = selected?.clues.some(clue => normalizeDuplicateKey(clue.clue_text) === normalizeDuplicateKey(itemForm.clueText)) ?? false;

  // Checklist visual alinhada aos requisitos de aprovação já validados pelo Worker.
  const reviewChecklist = selected ? (() => {
    const approvedImagePositions = new Set(selected.images.filter(image => image.validation_status === "approved").map(image => image.position));
    const approvedCluePositions = new Set(selected.clues.filter(clue => clue.validation_status === "approved").map(clue => clue.position));
    const checks = [
      { label: "Pelo menos 1 alias cadastrado", ready: selected.aliases.length >= 1, detail: `${selected.aliases.length} cadastrado(s)` },
      { label: "5 imagens aprovadas, uma por posição", ready: [1, 2, 3, 4, 5].every(position => approvedImagePositions.has(position)), detail: `${approvedImagePositions.size}/5 posições` },
      { label: "5 dicas aprovadas, uma por posição", ready: [1, 2, 3, 4, 5].every(position => approvedCluePositions.has(position)), detail: `${approvedCluePositions.size}/5 posições` },
      { label: "Pelo menos 1 curiosidade aprovada", ready: selected.facts.some(fact => fact.validation_status === "approved"), detail: `${selected.facts.filter(fact => fact.validation_status === "approved").length} aprovada(s)` },
    ];
    return { checks, ready: checks.every(check => check.ready), completed: checks.filter(check => check.ready).length };
  })() : null;

  const movieStatusOptions = [...new Set(movies.map(movie => movie.validation_status).filter(Boolean))].sort();
  const moviesWithPendingRequirements = movies.filter(movie =>
    movie.alias_count < 1 || movie.approved_image_count < 5 ||
    movie.approved_clue_count < 5 || movie.approved_fact_count < 1
  );
  const normalizedMovieSearch = normalizeDuplicateKey(movieSearch);
  const filteredMovies = movies.filter(movie => {
    const matchesSearch = !normalizedMovieSearch ||
      normalizeDuplicateKey(`${movie.display_title} ${movie.original_title}`).includes(normalizedMovieSearch);
    const matchesStatus = movieStatusFilter === "all" || movie.validation_status === movieStatusFilter;
    const isReady = movie.alias_count >= 1 && movie.approved_image_count >= 5 &&
      movie.approved_clue_count >= 5 && movie.approved_fact_count >= 1;
    const matchesReadiness = movieReadinessFilter === "all" ||
      (movieReadinessFilter === "pending" ? !isReady : isReady);
    return matchesSearch && matchesStatus && matchesReadiness;
  });
  const sortedMovies = [...filteredMovies].sort((a, b) => {
    if (movieSort === "title") return a.display_title.localeCompare(b.display_title, "pt-BR", { sensitivity: "base" });
    if (movieSort === "year") return (b.release_year ?? 0) - (a.release_year ?? 0) || a.display_title.localeCompare(b.display_title, "pt-BR");
    if (movieSort === "status") return a.validation_status.localeCompare(b.validation_status) || a.display_title.localeCompare(b.display_title, "pt-BR");
    return 0; // Preserva a ordenação padrão da API, que retorna updated_at DESC.
  });
  const totalMoviePages = Math.max(1, Math.ceil(sortedMovies.length / moviePageSize));
  const safeMoviePage = Math.min(moviePage, totalMoviePages);
  const paginatedMovies = sortedMovies.slice((safeMoviePage - 1) * moviePageSize, safeMoviePage * moviePageSize);
  const currentPendingIndex = moviesWithPendingRequirements.findIndex(movie => movie.id === selected?.movie.id);
  const nextPendingMovie = moviesWithPendingRequirements.length === 0
    ? null
    : moviesWithPendingRequirements[(currentPendingIndex + 1) % moviesWithPendingRequirements.length];

  if (!authenticated) return <main className="admin-shell"><section className="admin-login">
    <a className="admin-back" href="/"><ArrowLeft size={16}/> Voltar ao jogo</a>
    <div className="admin-brand"><span className="brand-mark"><Clapperboard size={20}/></span><span>MOVIE<span className="brand-accent">CHALLENGE</span></span></div>
    <span className="eyebrow"><ShieldCheck size={14}/> ÁREA RESTRITA</span>
    <h1>Painel <em>administrativo</em></h1>
    <p>Entre com o token administrativo configurado no Worker. Ele não será salvo no navegador.</p>
    <form onSubmit={(event) => { event.preventDefault(); void refresh(); }}>
      <label htmlFor="admin-token">Token de administrador</label>
      <div className="admin-token-field"><KeyRound size={17}/><input id="admin-token" type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="Cole seu token local" autoComplete="off"/></div>
      <button className="admin-primary" type="submit" disabled={!token.trim() || busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <ShieldCheck size={16}/>} Acessar catálogo</button>
    </form>
    {error && <p className="admin-error">{error}</p>}
    <small>O token é usado somente nas requisições desta sessão e não é persistido.</small>
  </section></main>;

  return <main className="admin-shell"><header className="admin-topbar"><a className="brand" href="/"><span className="brand-mark"><Clapperboard size={19}/></span><span>MOVIE<span className="brand-accent">CHALLENGE</span></span></a><div><span className="admin-status"><i/> ADMINISTRADOR</span><button className="admin-quiet" onClick={signOut}>Sair</button></div></header>
    <section className="admin-content"><div className="admin-heading"><div><span className="eyebrow"><Film size={14}/> GERENCIAMENTO DE CONTEÚDO</span><h1>Catálogo de <em>filmes</em></h1><p>Cadastre, revise e aprove os conteúdos antes de virarem desafios.</p></div><button className="admin-quiet" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15}/> Atualizar</button></div>
    <div className="admin-stats">{[["Filmes",stats.totalMovies],["Aprovados",stats.approvedMovies],["Rascunhos",stats.draftMovies],["Candidatos",stats.pendingCandidates],["Itens pendentes",stats.pendingContentItems]].map(([label,value])=><div className="admin-stat" key={String(label)}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <section className="admin-panel tmdb-panel"><div className="tmdb-panel-heading"><h2><Search size={17}/> Buscar filmes na TMDB</h2><span>IMPORTAÇÃO MANUAL</span></div><p className="tmdb-help">Pesquise títulos e salve os resultados como candidatos. A importação cria somente um rascunho no catálogo.</p><form className="tmdb-search" onSubmit={searchTmdb}><input aria-label="Pesquisar filmes na TMDB" placeholder="Ex.: Matrix, Interestelar, O Poderoso Chefão" value={tmdbQuery} onChange={e=>setTmdbQuery(e.target.value)} minLength={2} maxLength={100}/><button className="admin-primary" disabled={busy||tmdbQuery.trim().length<2}><Search size={15}/> Pesquisar</button></form>{tmdbMessage&&<p className="admin-empty">{tmdbMessage}</p>}{tmdbResults.length>0&&<div className="tmdb-results">{tmdbResults.map(movie=><article className="tmdb-result" key={movie.tmdbId}>{movie.posterPath?<img src={`https://image.tmdb.org/t/p/w185${movie.posterPath}`} alt={`Poster de ${movie.title}`} loading="lazy"/>:<div className="tmdb-no-poster"><Film size={20}/></div>}<div className="tmdb-result-info"><strong>{movie.title}</strong><small>{movie.originalTitle}{movie.releaseYear?` · ${movie.releaseYear}`:""}</small><p>{movie.overview||"Sinopse não disponível."}</p><small>Nota TMDB: {movie.voteAverage?.toFixed(1)??"—"} · Popularidade: {movie.popularity?.toFixed(1)??"—"}</small><div className="tmdb-result-actions"><a href={movie.sourceUrl} target="_blank" rel="noreferrer">Ver na TMDB</a>{selected&&<button type="button" className="admin-secondary" disabled={busy||selected.movie.tmdb_id===movie.tmdbId} onClick={()=>void linkTmdbToSelected(movie.tmdbId,movie.title)}>{selected.movie.tmdb_id===movie.tmdbId?"TMDB vinculada":"Vincular ao filme aberto"}</button>}<button className="admin-secondary" disabled={busy||tmdbCandidates.some(c=>c.external_id===String(movie.tmdbId))} onClick={()=>void saveTmdbCandidate(movie)}><Plus size={14}/> {tmdbCandidates.some(c=>c.external_id===String(movie.tmdbId))?(tmdbCandidates.find(c=>c.external_id===String(movie.tmdbId))?.status==="rejected"?"Rejeitado · restaurar":"Já salvo"):"Salvar candidato"}</button></div></div></article>)}</div>}<div className="tmdb-candidates"><div className="tmdb-candidates-toolbar"><h3>Candidatos TMDB</h3><label>Status<select value={tmdbCandidateStatus} onChange={event=>setTmdbCandidateStatus(event.target.value)}><option value="pending">Pendentes</option><option value="rejected">Rejeitados</option><option value="imported">Importados</option><option value="all">Todos</option></select></label></div>{tmdbCandidates.filter(candidate=>tmdbCandidateStatus==="all"||candidate.status===tmdbCandidateStatus).map(candidate=><div className="tmdb-candidate-row" key={candidate.id}><span><strong>{candidate.display_title||candidate.original_title}</strong><small>{candidate.release_year??"Ano desconhecido"} · TMDB #{candidate.external_id} · {candidate.status==="pending"?"Pendente":candidate.status==="rejected"?"Rejeitado":"Importado"}</small></span><div className="tmdb-candidate-actions">{candidate.status==="pending"&&<><button className="admin-secondary" disabled={busy} onClick={()=>void importTmdbCandidate(candidate.id)}><Download size={14}/> Criar rascunho</button><button className="tmdb-reject-button" disabled={busy} onClick={()=>void reviewTmdbCandidate(candidate.id,"reject")}><X size={14}/> Rejeitar</button></>}{candidate.status==="rejected"&&<button className="admin-secondary" disabled={busy} onClick={()=>void reviewTmdbCandidate(candidate.id,"restore")}><RefreshCw size={14}/> Restaurar</button>}{candidate.status==="imported"&&<span className="tmdb-status-chip">Já importado</span>}</div></div>)}{tmdbCandidates.filter(candidate=>tmdbCandidateStatus==="all"||candidate.status===tmdbCandidateStatus).length===0&&<p className="admin-empty">Nenhum candidato neste status.</p>}</div><p className="tmdb-attribution">Dados e imagens de prévia fornecidos pela TMDB. A prévia usa pôsteres apenas para identificação; eles não são adicionados às imagens do desafio. <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">The Movie Database (TMDB)</a></p></section>
    {notice && <p className="admin-notice">{notice}</p>}{error && <p className="admin-error">{error}</p>}
    <div className="admin-columns"><section className="admin-panel"><h2><Plus size={17}/> Novo filme</h2><form className="admin-form" onSubmit={createMovie}>
      <label>Título original<input required maxLength={200} value={form.originalTitle} onChange={e=>setForm({...form,originalTitle:e.target.value})}/></label>
      <label>Título exibido<input required maxLength={200} value={form.displayTitle} onChange={e=>setForm({...form,displayTitle:e.target.value})}/></label>
      <div className="admin-form-row"><label>Ano<input type="number" min="1888" max="2200" value={form.releaseYear} onChange={e=>setForm({...form,releaseYear:e.target.value})}/></label><label>Dificuldade<select value={form.difficulty} onChange={e=>setForm({...form,difficulty:e.target.value})}><option value="easy">Fácil</option><option value="medium">Médio</option><option value="hard">Difícil</option></select></label></div>
      <label>Direção<input maxLength={300} value={form.director} onChange={e=>setForm({...form,director:e.target.value})}/></label>
      <label>Sinopse<textarea rows={3} maxLength={3000} value={form.overview} onChange={e=>setForm({...form,overview:e.target.value})}/></label>
      <button className="admin-primary" disabled={busy}>Criar rascunho</button>
    </form></section>
    <section className="admin-panel"><h2><Film size={17}/> Filmes cadastrados</h2>
      <div className="catalog-filter-tools">
        <label className="catalog-search-field"><span>Buscar filme</span><div><Search size={15}/><input type="search" value={movieSearch} onChange={event=>{setMovieSearch(event.target.value);setMoviePage(1);}} placeholder="Título original ou exibido" aria-label="Buscar por título"/></div></label>
        <label><span>Status</span><select value={movieStatusFilter} onChange={event=>{setMovieStatusFilter(event.target.value);setMoviePage(1);}}><option value="all">Todos os status</option>{movieStatusOptions.map(status=><option key={status} value={status}>{status.replace(/[_-]+/g," ")}</option>)}</select></label>
        <label><span>Revisão</span><select value={movieReadinessFilter} onChange={event=>{setMovieReadinessFilter(event.target.value);setMoviePage(1);}}><option value="all">Todos os filmes</option><option value="pending">Com pendências</option><option value="ready">Prontos para revisão final</option></select></label>
        <label><span>Ordenar</span><select value={movieSort} onChange={event=>{setMovieSort(event.target.value);setMoviePage(1);}}><option value="updated">Mais recentes</option><option value="title">Título A–Z</option><option value="year">Ano mais recente</option><option value="status">Status</option></select></label>
      </div>
      <div className="catalog-review-shortcuts">
        <button type="button" className="admin-secondary" onClick={()=>{setMovieSearch("");setMovieStatusFilter("all");setMovieReadinessFilter("pending");}} disabled={moviesWithPendingRequirements.length===0}>Mostrar pendentes ({moviesWithPendingRequirements.length})</button>
        <button type="button" className="admin-secondary" onClick={()=>{if(nextPendingMovie){setMovieSearch("");setMovieStatusFilter("all");setMovieReadinessFilter("pending");void openMovie(nextPendingMovie.id);}}} disabled={!nextPendingMovie||busy}>Abrir próximo pendente</button>
      </div>
      <div className="catalog-filter-summary"><span>Exibindo <strong>{filteredMovies.length}</strong> de <strong>{movies.length}</strong> filmes · Página <strong>{safeMoviePage}/{totalMoviePages}</strong></span><span><strong>{movies.filter(movie=>movie.validation_status==="approved").length}</strong> aprovados · <strong>{movies.filter(movie=>movie.validation_status!=="approved").length}</strong> não aprovados · <strong>{moviesWithPendingRequirements.length}</strong> com pendências</span>
        {(movieSearch||movieStatusFilter!=="all"||movieReadinessFilter!=="all")&&<button type="button" className="admin-quiet" onClick={()=>{setMovieSearch("");setMovieStatusFilter("all");setMovieReadinessFilter("all");}}>Limpar filtros</button>}
      </div>
      <div className="admin-movie-list">{paginatedMovies.map(movie=><div key={movie.id} className={`admin-movie-row-wrap ${selected?.movie.id===movie.id?"active":""}`}><button type="button" className="admin-movie-row" onClick={()=>void openMovie(movie.id)}><span><strong>{movie.display_title}</strong><small>{movie.original_title}{movie.release_year?` · ${movie.release_year}`:" · Ano não informado"} · {movie.approved_image_count}/5 imagens · {movie.approved_clue_count}/5 dicas</small></span><i className={`status-${movie.validation_status}`}>{movie.validation_status.replace(/[_-]+/g," ")}</i></button>{movie.validation_status==="draft"&&<button type="button" className="catalog-delete-draft" title={`Excluir draft ${movie.display_title}`} aria-label={`Excluir draft ${movie.display_title}`} disabled={busy} onClick={()=>void deleteDraftMovie(movie)}><Trash2 size={15}/></button>}</div>)}{movies.length===0&&<p className="admin-empty">Nenhum filme cadastrado ainda.</p>}{movies.length>0&&filteredMovies.length===0&&<p className="admin-empty">Nenhum filme corresponde aos filtros. Ajuste a busca ou limpe os filtros.</p>}</div><div className="catalog-pagination"><label>Por página <select value={moviePageSize} onChange={event=>{setMoviePageSize(Number(event.target.value));setMoviePage(1);}}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label><div><button type="button" className="admin-secondary" disabled={safeMoviePage<=1} onClick={()=>setMoviePage(page=>Math.max(1,page-1))}><ChevronLeft size={15}/> Anterior</button><span>{safeMoviePage} / {totalMoviePages}</span><button type="button" className="admin-secondary" disabled={safeMoviePage>=totalMoviePages} onClick={()=>setMoviePage(page=>Math.min(totalMoviePages,page+1))}>Próxima <ChevronRight size={15}/></button></div></div>
    </section></div>
    {selected && <section className="admin-panel admin-detail"><div className="admin-detail-heading"><div><span className="eyebrow">FICHA DO FILME</span><h2>{selected.movie.display_title} <small>({selected.movie.release_year ?? "—"})</small></h2><p>Status: <b>{selected.movie.validation_status}</b></p></div>{selected.movie.validation_status==="draft"&&<button type="button" className="catalog-delete-draft detail-delete" disabled={busy} onClick={()=>void deleteDraftMovie(selected.movie)}><Trash2 size={15}/> Excluir draft</button>}<button className="admin-quiet" onClick={()=>setSelected(null)}>Fechar</button></div>
      <div className="challenge-preview-toolbar"><div><span className="eyebrow">SIMULAÇÃO LOCAL</span><p>Confira como o conteúdo do rascunho pode aparecer no desafio.</p></div><button type="button" className="admin-secondary" onClick={()=>{setShowChallengePreview(value=>!value);setPreviewPosition(1);setPreviewAnswer(false);}}>{showChallengePreview?"Fechar prévia":"Abrir prévia do desafio"}</button></div>
      {showChallengePreview&&<section className="challenge-preview-card" aria-label="Prévia simulada do desafio"><div className="challenge-preview-top"><span>DESAFIO · TENTATIVA {previewPosition}/5</span><span>SIMULAÇÃO · NÃO CONTA PONTOS</span></div><div className="challenge-preview-stage">{selected.images.find(image=>image.position===previewPosition)?.image_reference?<img src={selected.images.find(image=>image.position===previewPosition)!.image_reference} alt={`Imagem de prévia na posição ${previewPosition}`}/>:<div className="challenge-preview-empty"><Film size={25}/><span>Imagem {previewPosition} ainda não cadastrada</span></div>}<div className="challenge-preview-caption"><small>PISTA VISUAL {previewPosition}</small><strong>{previewAnswer?selected.movie.display_title:"Título oculto durante a tentativa"}</strong><span>{selected.movie.release_year??"Ano não informado"} · prévia administrativa</span></div></div><div className="challenge-preview-clue"><span>DICA {previewPosition}</span><p>{selected.clues.find(clue=>clue.position===previewPosition)?.clue_text??"Nenhuma dica cadastrada nesta posição."}</p></div><div className="challenge-preview-controls"><button type="button" className="admin-secondary" disabled={previewPosition===1} onClick={()=>{setPreviewPosition(position=>Math.max(1,position-1));setPreviewAnswer(false);}}>← Anterior</button><div className="challenge-preview-dots">{[1,2,3,4,5].map(position=><button type="button" key={position} aria-label={`Ver tentativa ${position}`} className={previewPosition===position?"active":""} onClick={()=>{setPreviewPosition(position);setPreviewAnswer(false);}}>{position}</button>)}</div><button type="button" className="admin-secondary" disabled={previewPosition===5} onClick={()=>{setPreviewPosition(position=>Math.min(5,position+1));setPreviewAnswer(false);}}>Próxima →</button></div><button type="button" className="challenge-preview-reveal" onClick={()=>setPreviewAnswer(value=>!value)}>{previewAnswer?"Ocultar resposta":"Simular revelação da resposta"}</button>{previewAnswer&&<div className="challenge-preview-answer"><strong>{selected.movie.display_title}</strong><p>{selected.facts.find(fact=>fact.validation_status==="approved")?.fact_text??"Nenhuma curiosidade aprovada disponível para a tela final."}</p></div>}<p className="challenge-preview-disclaimer">Esta prévia usa os dados atualmente cadastrados, inclusive itens pendentes, apenas para revisão visual. Ela não envia respostas à API e não modifica o estado do filme.</p></section>}
      <div className="admin-content-grid"><section><h3>Aliases ({selected.aliases.length})</h3><form className="admin-inline-form" onSubmit={e=>void addItem("aliases",e)}><input required placeholder="Nome alternativo" value={itemForm.alias} onChange={e=>setItemForm({...itemForm,alias:e.target.value})}/><button aria-label="Adicionar alias"><Plus size={16}/></button></form>{selected.aliases.map(a=><p className="admin-list-item" key={a.id}>{a.alias}</p>)}</section>
      <section><h3>Imagens ({selected.images.length}/5)</h3>
      <div className="image-position-tracker" aria-label="Progresso das cinco posições de imagem">
        <div className="image-position-tracker-heading"><strong>Sequência visual do desafio</strong><span>{selected.images.filter(image=>image.validation_status==="approved").length}/5 aprovadas</span></div>
        <div className="image-position-slots">{[1,2,3,4,5].map(position=>{const entries=selected.images.filter(image=>image.position===position);const approved=entries.some(image=>image.validation_status==="approved");const pending=entries.length>0&&!approved;const status=approved?"approved":pending?"pending":"empty";return <div className={`image-position-slot ${status}`} key={position}><span className="image-position-number">{position}</span><div className="image-position-thumb">{entries[0]?.image_reference?<img src={entries[0].image_reference} alt={`Prévia da imagem na posição ${position}`} loading="lazy"/>:<span>{position}</span>}</div><strong>{approved?"Aprovada":pending?"Pendente":"Vazia"}</strong>{entries.length>1&&<small>{entries.length} registros</small>}</div>})}</div>
        <p className="image-position-hint">As posições representam a ordem em que as cenas serão reveladas. Somente imagens aprovadas contam como prontas.</p>
      </div>
      <div className="tmdb-image-toolbar"><button type="button" className="admin-secondary" disabled={busy||!selected.movie.tmdb_id} onClick={()=>void loadTmdbBackdrops()}><RefreshCw size={14}/> Buscar cenas na TMDB</button><span>Backdrops · imagens de cena</span></div>{tmdbImageMessage&&<p className="admin-empty">{tmdbImageMessage}</p>}{tmdbBackdrops.length>0&&<div className="tmdb-backdrop-grid">{tmdbBackdrops.map(image=>{const selectedImage=selectedTmdbBackdrops.find(item=>item.filePath===image.filePath);const isEditingSelection=editingImageId!==null&&selectedTmdbBackdrop?.filePath===image.filePath;const isSelected=Boolean(selectedImage)||isEditingSelection;return <article className={`tmdb-backdrop-card ${isSelected?"is-selected":""}`} key={image.filePath}><div className="tmdb-backdrop-image-wrap"><img src={image.imageUrl} alt={`Cena disponível do filme ${selected.movie.display_title}`} loading="lazy"/>{isSelected&&<span className="tmdb-selected-badge"><CheckCircle2 size={13}/> {selectedImage?`POSIÇÃO ${selectedImage.position}`:"SELECIONADA"}</span>}</div><div><small>{image.width&&image.height?`${image.width} × ${image.height}`:"Backdrop TMDB"} · votos {image.voteCount??0}</small><button type="button" aria-pressed={isSelected} className={isSelected?"tmdb-selected-button":"admin-secondary"} onClick={()=>chooseTmdbBackdrop(image)}>{selectedImage?<><CheckCircle2 size={13}/> Selecionada · {selectedImage.position}</>:isEditingSelection?<><CheckCircle2 size={13}/> Selecionada</>:"Selecionar imagem"}</button></div></article>})}</div>}
      {selectedTmdbBackdrops.length>0&&<div className="tmdb-selection-confirm"><div className="tmdb-selection-title"><CheckCircle2 size={17}/><div><strong>{selectedTmdbBackdrops.length}/5 imagens selecionadas para salvar juntas</strong><small>As posições seguem a ordem escolhida. Você pode reorganizar cada imagem antes de enviar; todas serão cadastradas como pendentes em uma única operação.</small></div><button type="button" aria-label="Limpar seleção" title="Limpar seleção" onClick={()=>setSelectedTmdbBackdrops([])}><X size={15}/></button></div><div className="tmdb-batch-selection-list">{[...selectedTmdbBackdrops].sort((a,b)=>a.position-b.position).map((image,index)=><div className="tmdb-batch-selection-item" key={image.filePath}><img src={image.imageUrl} alt={`Imagem selecionada para posição ${image.position}`} loading="lazy"/><div><strong>Imagem da posição {image.position}</strong><small>{image.filePath}</small><label>Posição<select aria-label={`Posição da imagem selecionada ${index+1}`} value={String(image.position)} onChange={event=>{const nextPosition=Number(event.target.value);setSelectedTmdbBackdrops(current=>current.map(item=>item.filePath===image.filePath?{...item,position:nextPosition}:item.position===nextPosition?{...item,position:image.position}:item));}}>{[1,2,3,4,5].map(position=><option key={position} value={position} disabled={selected.images.some(existing=>existing.position===position)}>{`Imagem ${position}`}</option>)}</select></label></div><button type="button" className="tmdb-batch-remove" aria-label={`Remover imagem da posição ${image.position} da seleção`} onClick={()=>setSelectedTmdbBackdrops(current=>current.filter(item=>item.filePath!==image.filePath))}><X size={15}/></button></div>)}</div></div>}
      {editingImageId&&selectedTmdbBackdrop&&<div className="tmdb-selection-confirm"><div className="tmdb-selection-title"><CheckCircle2 size={17}/><div><strong>Imagem selecionada para substituir</strong><small>Esta cena será aplicada ao registro que está em edição.</small></div><button type="button" aria-label="Limpar seleção" title="Limpar seleção" onClick={()=>setSelectedTmdbBackdrop(null)}><X size={15}/></button></div><div className="tmdb-selection-preview"><img src={selectedTmdbBackdrop.imageUrl} alt="Prévia da imagem selecionada"/><div><b>Arquivo TMDB</b><code>{selectedTmdbBackdrop.filePath}</code><span>{selectedTmdbBackdrop.width&&selectedTmdbBackdrop.height?`${selectedTmdbBackdrop.width} × ${selectedTmdbBackdrop.height}`:"Dimensões não informadas"}</span></div></div></div>}
      <form className="admin-stack-form tmdb-image-add-form" onSubmit={e=>void addItem("images",e)}><label className="tmdb-form-label">{selectedTmdbBackdrops.length>0?"Etapa final: confira a sequência e salve as imagens": "Adicionar imagem manualmente"}</label>{selectedTmdbBackdrops.length===0&&<><input required placeholder="URL HTTPS ou caminho da imagem" value={itemForm.imageReference} onChange={e=>{setSelectedTmdbBackdrop(null);setItemForm({...itemForm,imageReference:e.target.value,imageSourceName:"Manual",imageSourceAssetId:"",imageAttributionText:"Verificar direitos de uso e atribuição antes de usar publicamente."});}}/><label className="tmdb-position-label">Próxima posição sugerida (você pode alterar)<select value={itemForm.imagePosition} onChange={e=>setItemForm({...itemForm,imagePosition:e.target.value})}>{[1,2,3,4,5].map(n=><option key={n} value={n} disabled={selected.images.some(image=>image.position===n)}>{`Imagem ${n}${n===1?" · primeira pista visual":n===5?" · última pista visual":""}`}</option>)}</select><small>Esta ordem define em qual tentativa a imagem será revelada.</small></label>{(imagePositionOccupied||imageReferenceRepeated)&&<p className="catalog-duplicate-warning">{imagePositionOccupied?`A posição ${itemForm.imagePosition} já está ocupada. `:""}{imageReferenceRepeated?"Esta referência já aparece neste filme.":"Selecione uma posição vazia."}</p>}</>}<button className="admin-primary tmdb-add-selected" disabled={busy||(selectedTmdbBackdrops.length===0&&(!itemForm.imageReference.trim()||imagePositionOccupied||imageReferenceRepeated))}><Plus size={15}/> {selectedTmdbBackdrops.length>0?`Salvar ${selectedTmdbBackdrops.length} imagens juntas`:"Adicionar imagem como pendente"}</button></form>{selected.images.map(i=><div className="admin-image-management-row" key={i.id}>
        <div className="admin-image-management-preview"><img src={i.image_reference} alt={`Imagem cadastrada na posição ${i.position}`} loading="lazy"/><div><strong>Imagem {i.position}</strong><span className={`admin-image-status ${i.validation_status}`}>{i.validation_status === "approved" ? "Aprovada" : i.validation_status === "rejected" ? "Rejeitada" : "Pendente"}</span><small>{i.source_name || "Fonte não informada"}</small></div></div>
        {editingImageId === i.id ? <div className="admin-image-edit-form"><label>Referência da imagem<input value={editImageForm.imageReference} onChange={event=>setEditImageForm(current=>({...current,imageReference:event.target.value}))} placeholder="URL HTTPS ou caminho /..."/></label><label>Posição<select value={editImageForm.position} onChange={event=>setEditImageForm(current=>({...current,position:event.target.value}))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>Imagem {n}</option>)}</select></label><label>Fonte<input value={editImageForm.sourceName} onChange={event=>setEditImageForm(current=>({...current,sourceName:event.target.value}))}/></label><label>ID do arquivo<input value={editImageForm.sourceAssetId} onChange={event=>setEditImageForm(current=>({...current,sourceAssetId:event.target.value}))}/></label><label>Atribuição<input value={editImageForm.attributionText} onChange={event=>setEditImageForm(current=>({...current,attributionText:event.target.value}))}/></label><div className="admin-image-edit-actions"><button type="button" className="admin-primary" disabled={busy||!editImageForm.imageReference.trim()} onClick={()=>void saveImageEdit(i.id)}>Salvar substituição</button><button type="button" className="admin-secondary" disabled={busy} onClick={()=>setEditingImageId(null)}>Cancelar</button>{selectedTmdbBackdrop&&<button type="button" className="admin-secondary" onClick={()=>setEditImageForm(current=>({...current,imageReference:selectedTmdbBackdrop.imageUrl,sourceName:"TMDB",sourceAssetId:selectedTmdbBackdrop.filePath,attributionText:"Image source: TMDB. Review applicable attribution and image usage terms before public use."}))}>Usar imagem TMDB selecionada</button>}</div><small>Ao substituir uma cena, ela volta para pendente e precisa ser aprovada novamente.</small></div> : <div className="admin-image-management-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={()=>beginEditImage(i)}>Editar / substituir</button>{i.validation_status!=="approved"&&<button type="button" className="admin-secondary" disabled={busy} onClick={()=>void validateItem("image",i.id,"approved")}>Aprovar</button>}<button type="button" className="catalog-delete-draft" disabled={busy} onClick={()=>void deleteImage(i)}><Trash2 size={13}/> Excluir</button></div>}
      </div>)}<p className="tmdb-image-note">A seleção apenas registra a referência da imagem. Confirme a adequação da cena, os direitos de uso e a atribuição antes de aprová-la para o jogo.</p></section>
      <section><h3>Dicas ({selected.clues.length}/5)</h3><form className="admin-stack-form" onSubmit={e=>void addItem("clues",e)}><textarea required rows={2} placeholder="Texto da dica" value={itemForm.clueText} onChange={e=>setItemForm({...itemForm,clueText:e.target.value})}/><label className="tmdb-position-label">Próxima posição sugerida (você pode alterar)<select value={itemForm.cluePosition} onChange={e=>setItemForm({...itemForm,cluePosition:e.target.value})}>{[1,2,3,4,5].map(n=><option key={n} value={n}>Posição {n}</option>)}</select><small>A sugestão considera a primeira posição vazia de 1 a 5.</small></label>{(cluePositionOccupied||clueTextRepeated)&&<p className="catalog-duplicate-warning">{cluePositionOccupied?`A posição ${itemForm.cluePosition} já está ocupada. `:""}{clueTextRepeated?"Esta dica já está cadastrada.":"Escolha uma posição vazia."}</p>}<button className="admin-secondary" disabled={busy||!itemForm.clueText.trim()||cluePositionOccupied||clueTextRepeated}><Plus size={14}/> Adicionar dica</button></form>{selected.clues.map(c=><div className="admin-review-item catalog-text-item" key={c.id}>{editingClueId===c.id?<div className="catalog-text-edit"><textarea rows={3} value={editClueForm.clueText} onChange={event=>setEditClueForm(current=>({...current,clueText:event.target.value}))}/><label>Posição<select value={editClueForm.position} onChange={event=>setEditClueForm(current=>({...current,position:event.target.value}))}>{[1,2,3,4,5].map(position=><option key={position} value={position}>Dica {position}</option>)}</select></label><div><button type="button" disabled={busy} onClick={()=>void saveClueEdit(c.id)}>Salvar</button><button type="button" disabled={busy} onClick={()=>setEditingClueId(null)}>Cancelar</button></div></div>:<><span><strong>Dica {c.position}</strong><small>{c.clue_text}</small><em>{c.validation_status}</em></span><div className="catalog-text-actions"><button type="button" disabled={busy} onClick={()=>beginEditClue(c)}>Editar</button>{c.validation_status!=="approved"&&<button type="button" disabled={busy} onClick={()=>void validateItem("clue",c.id,"approved")}>Aprovar</button>}<button type="button" className="catalog-text-delete" disabled={busy} onClick={()=>void deleteTextItem("clues",c)}>Excluir</button></div></>}</div>)}</section>
      <section><h3>Curiosidades ({selected.facts.length})</h3><form className="admin-stack-form" onSubmit={e=>void addItem("facts",e)}><textarea required rows={2} placeholder="Curiosidade verificada" value={itemForm.factText} onChange={e=>setItemForm({...itemForm,factText:e.target.value})}/><input required placeholder="Nome da fonte" value={itemForm.sourceTitle} onChange={e=>setItemForm({...itemForm,sourceTitle:e.target.value})}/><input required type="url" placeholder="https://fonte-oficial..." value={itemForm.sourceUrl} onChange={e=>setItemForm({...itemForm,sourceUrl:e.target.value})}/><button className="admin-secondary"><Plus size={14}/> Adicionar curiosidade</button></form>{selected.facts.map(f=><div className="admin-review-item catalog-text-item" key={f.id}>{editingFactId===f.id?<div className="catalog-text-edit"><textarea rows={3} value={editFactForm.factText} onChange={event=>setEditFactForm(current=>({...current,factText:event.target.value}))}/><input value={editFactForm.sourceTitle} onChange={event=>setEditFactForm(current=>({...current,sourceTitle:event.target.value}))} placeholder="Nome da fonte"/><input type="url" value={editFactForm.sourceUrl} onChange={event=>setEditFactForm(current=>({...current,sourceUrl:event.target.value}))} placeholder="URL HTTPS da fonte"/><div><button type="button" disabled={busy} onClick={()=>void saveFactEdit(f.id)}>Salvar</button><button type="button" disabled={busy} onClick={()=>setEditingFactId(null)}>Cancelar</button></div></div>:<><span><strong>{f.source_title}</strong><small>{f.fact_text}</small><em>{f.validation_status}</em></span><div className="catalog-text-actions"><button type="button" disabled={busy} onClick={()=>beginEditFact(f)}>Editar</button>{f.validation_status!=="approved"&&<button type="button" disabled={busy} onClick={()=>void validateItem("fact",f.id,"approved")}>Aprovar</button>}<button type="button" className="catalog-text-delete" disabled={busy} onClick={()=>void deleteTextItem("facts",f)}>Excluir</button></div></>}</div>)}</section></div>
      <section className="movie-review-checklist" aria-label="Checklist de aprovação do filme">
        <div className="movie-review-checklist-heading"><div><span className="eyebrow">ETAPA FINAL</span><h3>Revisão antes de aprovar</h3></div><span className={`movie-review-progress ${reviewChecklist?.ready ? "ready" : "incomplete"}`}>{reviewChecklist?.completed ?? 0}/4 concluídos</span></div>
        <ul>{reviewChecklist?.checks.map((check, index) => <li className={check.ready ? "review-check-ready" : "review-check-pending"} key={index}><span className="review-check-icon" aria-hidden="true">{check.ready ? "✓" : "○"}</span><span className="review-check-label">{check.label}</span><small>{check.detail}</small></li>)}</ul>
        <div className="admin-approval"><p>{reviewChecklist?.ready ? "Tudo certo! Os requisitos visuais estão completos. A aprovação final ainda será confirmada pela API." : "Complete os itens pendentes acima para liberar a aprovação do filme."}</p><button className="admin-primary" onClick={()=>void approveMovie()} disabled={busy || !reviewChecklist?.ready}><Check size={16}/> Aprovar filme para o catálogo</button></div>
      </section>
    </section>}
    <p className="admin-footnote"><KeyRound size={13}/> A área administrativa exige token do Worker. Não compartilhe o token nem o inclua no Git.</p></section>
  </main>;
}
