import { movies, type Movie } from "./data";

const TIME_ZONE = "America/Sao_Paulo";

function dateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function previousDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  return previous.toISOString().slice(0, 10);
}

export function getChallengeIdentity(now = new Date()) {
  const parts = dateParts(now);
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = Number(parts.hour);

  if (hour < 8) return { date: previousDate(today), slot: "20:00" };
  if (hour < 20) return { date: today, slot: "08:00" };
  return { date: today, slot: "20:00" };
}

function hash(value: string) {
  let result = 0;
  for (let i = 0; i < value.length; i += 1) {
    result = (result * 31 + value.charCodeAt(i)) >>> 0;
  }
  return result;
}

export function getDailyMovie(): Movie {
  const identity = getChallengeIdentity();
  const index = hash(`${identity.date}-${identity.slot}`) % movies.length;
  return movies[index];
}

export function normalizeAnswer(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]/g, "");
}

export function isCorrectAnswer(guess: string, movie: Movie) {
  const normalizedGuess = normalizeAnswer(guess);
  return movie.acceptedAnswers.some(
    (answer) => normalizeAnswer(answer) === normalizedGuess,
  );
}

export function getPoints(attempt: number) {
  return [100, 80, 60, 40, 20][attempt - 1] ?? 0;
}

export function getNextChallengeLabel(now = new Date()) {
  const parts = dateParts(now);
  const hour = Number(parts.hour);
  return hour < 8 ? "08:00" : hour < 20 ? "20:00" : "08:00";
}