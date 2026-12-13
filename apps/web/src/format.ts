export function formatChips(cents: number): string {
  const neg = cents < 0;
  const value = Math.abs(Math.trunc(cents));
  const whole = Math.floor(value / 100);
  const frac = value % 100;
  const body = whole.toLocaleString("en-US");
  if (frac === 0) return `${neg ? "-" : ""}${body}`;
  return `${neg ? "-" : ""}${body}.${String(frac).padStart(2, "0")}`;
}

export function formatJackpot(cents: number): string {
  const value = Math.abs(Math.trunc(cents));
  const whole = Math.floor(value / 100);
  const frac = value % 100;
  return `${whole.toLocaleString("en-US")}.${String(frac).padStart(2, "0")}`;
}

export function stakesLine(sb: number, bb: number, ante: number): string {
  const base = `${formatChips(sb)}/${formatChips(bb)}`;
  return ante > 0 ? `${base}(${formatChips(ante)})` : base;
}

export function equityText(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const frac = hundredths % 100;
  return `${whole}.${String(frac).padStart(2, "0")}%`;
}

export function clock(totalSeconds: number): string {
  const sec = Math.max(0, totalSeconds);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"];

export function rankChar(card: number): string {
  return RANKS[card % 13] ?? "?";
}

export function suitIndex(card: number): number {
  return Math.floor(card / 13);
}
