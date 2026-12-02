import { formatCount } from "../format";
import type { SignalId } from "../signals";
import type { Evidence } from "./fusion";

/** Une pastille par signal, en clair : « 14 k votes Reddit », « 5 rédactions ». */
export interface SignalPill {
  readonly signal: SignalId;
  readonly text: string;
  /** Le détail de chaque élément, pour l'info-bulle. */
  readonly tooltip: string;
}

const UNIT: Readonly<Record<SignalId, (n: number) => string>> = {
  presse: (n) => `${Math.round(n)} rédaction${Math.round(n) > 1 ? "s" : ""}`,
  communautes: () => "Reddit / HN",
  reddit: (n) => `${formatCount(n)} votes Reddit`,
  hackernews: (n) => `${formatCount(n)} pts Hacker News`,
  gtrends: (n) => `${formatCount(n)}+ recherches Google`,
  gnews: () => "à la une de Google News",
  wiki: (n) => `${formatCount(n)} vues Wikipédia`,
  bluesky: (n) => `${formatCount(n)} posts Bluesky`,
  mastodon: (n) => `${formatCount(n)} partages Mastodon`,
  github: (n) => `${formatCount(n)} étoiles GitHub`,
  huggingface: (n) => `${formatCount(n)} j'aime Hugging Face`,
  lobsters: (n) => `${formatCount(n)} pts Lobsters`,
  devto: (n) => `${formatCount(n)} réactions dev.to`,
  producthunt: () => "sur Product Hunt",
  steam: (n) => (n >= 10_000 ? `${formatCount(n)} joueurs Steam` : "dans les ventes Steam"),
};

/** Regroupe les preuves par signal (la plus forte donne le chiffre). Pure, testée. */
export function signalPills(evidence: readonly Evidence[]): SignalPill[] {
  const by = new Map<SignalId, Evidence[]>();
  for (const e of evidence) by.set(e.signal, [...(by.get(e.signal) ?? []), e]);
  return [...by.entries()].map(([signal, list]) => {
    const best = Math.max(...list.map((e) => e.magnitude));
    // La presse compte des rédactions : le chiffre est dans le détail (« 5 rédactions, dont… »).
    const presseCount = signal === "presse" ? Number(list[0]?.detail.match(/^(\d+)/)?.[1] ?? best) : best;
    return { signal, text: UNIT[signal](presseCount), tooltip: list.map((e) => `${e.title} — ${e.detail}`).join("\n") };
  });
}

/** Intensité de 1 à 5 d'après le score. Pure, testée. */
export function intensity(score: number): number {
  if (score >= 160) return 5;
  if (score >= 110) return 4;
  if (score >= 70) return 3;
  if (score >= 40) return 2;
  return 1;
}
