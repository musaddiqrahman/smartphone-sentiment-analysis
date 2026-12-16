// ONE place for every colour of the app. Change a value here and the whole UI
// (CSS and charts) follows. Colours are written as hex codes such as "#facc15".
import type { Sentiment } from "./api/types";

export interface Theme {
  text: string; // all text: titles, labels, axis numbers, captions
  muted: string; // slightly softer text (still bright)
  background: [string, string, string]; // page gradient
  card: string;
  cardAlt: string;
  border: string;
  grid: string;
  sentiment: Record<Sentiment, string>;
  blue: string;
  purple: string;
  pink: string;
  palette: string[]; // series colours (radar, comparison charts)
  // message boxes (warnings, hints)
  alertText: string;
  alertBackground: string;
  alertBorder: string;
}

export const theme: Theme = {
  text: "#ffffff",
  muted: "#e2e8f0",
  background: ["#050b18", "#0a1428", "#080d1c"],
  card: "rgba(18,38,68,.92)",
  cardAlt: "rgba(23,28,61,.92)",
  border: "rgba(96,165,250,.28)",
  grid: "rgba(255,255,255,.12)",
  sentiment: { Positive: "#22c55e", Neutral: "#facc15", Negative: "#ef4444" },
  blue: "#38bdf8",
  purple: "#a78bfa",
  pink: "#f472b6",
  palette: ["#38bdf8", "#a78bfa", "#f472b6", "#facc15", "#22c55e", "#fb923c"],
  alertText: "#ffffff",
  alertBackground: "rgba(56,189,248,.14)",
  alertBorder: "rgba(56,189,248,.45)",
};

/** Push the theme into CSS variables (called once at start-up). */
export function applyTheme(target: HTMLElement = document.documentElement): void {
  const set = (name: string, value: string) => target.style.setProperty(name, value);
  set("--text", theme.text);
  set("--muted", theme.muted);
  set("--bg1", theme.background[0]);
  set("--bg2", theme.background[1]);
  set("--bg3", theme.background[2]);
  set("--card", theme.card);
  set("--card-alt", theme.cardAlt);
  set("--border", theme.border);
  set("--grid", theme.grid);
  set("--pos", theme.sentiment.Positive);
  set("--neu", theme.sentiment.Neutral);
  set("--neg", theme.sentiment.Negative);
  set("--blue", theme.blue);
  set("--purple", theme.purple);
  set("--pink", theme.pink);
  set("--alert-text", theme.alertText);
  set("--alert-bg", theme.alertBackground);
  set("--alert-border", theme.alertBorder);
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Heat-map cell colour: the bigger the value, the stronger the colour. */
export function heatColor(value: number, max: number, hex: string = theme.sentiment.Negative): string {
  if (!max || value <= 0) return "rgba(255,255,255,.04)";
  return hexToRgba(hex, 0.15 + 0.75 * Math.min(1, value / max));
}

/** Red to yellow to green for a net score between -100 and +100. */
export function netColor(net: number): string {
  if (net >= 20) return theme.sentiment.Positive;
  if (net <= -20) return theme.sentiment.Negative;
  return theme.sentiment.Neutral;
}
