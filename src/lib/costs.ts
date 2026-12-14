import fs from "node:fs";
import path from "node:path";
import { readRateLimits, type StoredLimits } from "./claude-limits";
import { config } from "./config";
import { loadTrendsConfig, selectionFor, type TrendsConfig } from "./trends/config";

/**
 * Coût estimé d'une action avant de cliquer : appels à Claude (abonnement) et crédits
 * ScrapeCreators, d'après la configuration. Estimations, pas des factures.
 */

export type CostKind =
  | { kind: "releve"; zone: string }
  | { kind: "matin" }
  | { kind: "brief" }
  | { kind: "balayage"; zone: string; theme: string }
  | { kind: "resume" }
  | { kind: "fiche" }
  | { kind: "semaine" }
  | { kind: "question" };

export interface Cost {
  readonly claude: number;
  /** Crédits ScrapeCreators : [min, max]. */
  readonly credits: readonly [number, number];
}

const redditSubs = (cfg: TrendsConfig, zone: string): number => {
  const z = cfg.tableau.zones[zone];
  if (!z?.communautes) return 0;
  return (z.reddit ?? selectionFor(cfg, zone, "tout").subreddits).filter((s) => !["all", "popular"].includes(s.toLowerCase())).length;
};

/** Estimation pure à partir de la configuration. Testée. */
export function estimateCost(k: CostKind, cfg: TrendsConfig): Cost {
  switch (k.kind) {
    case "releve": {
      // Regroupement de la presse + fusion des signaux ; un crédit par subreddit.
      const n = redditSubs(cfg, k.zone);
      return { claude: 2, credits: [n, n] };
    }
    case "matin": {
      const zones = Object.keys(cfg.tableau.zones);
      const credits = zones.reduce((s, z) => s + redditSubs(cfg, z), 0);
      return { claude: zones.length * 3, credits: [credits, credits] };
    }
    case "brief":
      // Rédaction ; le moteur peut compléter Reddit via ScrapeCreators quand c'est maigre.
      return { claude: 1, credits: [0, 10] };
    case "balayage": {
      const subs = selectionFor(cfg, k.zone, k.theme).subreddits.filter((s) => !["all", "popular"].includes(s.toLowerCase())).length;
      return { claude: 2, credits: [subs, subs] };
    }
    default:
      return { claude: 1, credits: [0, 0] };
  }
}

/** L'IA qui rédige : son nom dans l'estimation, ou null sans IA (rien n'est appelé). */
export interface AiEngine {
  readonly label: string;
}

/** Le programme se lance-t-il ? Chemin direct, sinon recherche dans le PATH, sans le lancer. */
function onPath(bin: string): boolean {
  const dirs = bin.includes("/") ? [""] : (process.env.PATH ?? "").split(path.delimiter);
  return dirs.some((d) => {
    try {
      fs.accessSync(path.join(d, bin), fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

/** Claude Code s'il est réglé et installé. Une IA locale se branchera ici avec son propre nom. */
export function aiEngine(): AiEngine | null {
  const cfg = config();
  if (cfg.synthProvider === "claude-code" && onPath(cfg.claudeBin)) return { label: "Claude" };
  if (cfg.synthProvider === "ollama" && cfg.ollamaModel) return { label: "IA locale" };
  return null;
}

/** « ≈ 3 appels Claude · 3 crédits » ; sans IA, les crédits seuls, ou null. Pure, testée. */
export function costText(c: Cost, ai: AiEngine | null = { label: "Claude" }): string | null {
  const parts = ai && c.claude ? [`${c.claude} appel${c.claude > 1 ? "s" : ""} ${ai.label}`] : [];
  const [lo, hi] = c.credits;
  if (hi > 0) parts.push(lo === hi ? `${hi} crédit${hi > 1 ? "s" : ""}` : `${lo} à ${hi} crédits`);
  return parts.length ? `≈ ${parts.join(" · ")}` : null;
}

/**
 * Avertissement si la session (5 h) ou la semaine Claude est presque épuisée,
 * d'après la dernière mesure encore valable. Pure, testée.
 */
export function budgetWarning(limits: StoredLimits | null, now: Date = new Date()): string | null {
  if (!limits) return null;
  const hm = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
  const valid = (w: StoredLimits["fiveHour"]) => w && (!w.resetsAt || new Date(w.resetsAt) > now);
  const five = limits.fiveHour;
  if (valid(five) && five!.utilization >= 0.9) {
    return `Ta session Claude est à ${Math.round(five!.utilization * 100)} % : l'action risque d'échouer (brief sans IA)${five!.resetsAt ? `, réinitialisation à ${hm.format(new Date(five!.resetsAt))}` : ""}.`;
  }
  const week = limits.sevenDay;
  if (valid(week) && week!.utilization >= 0.9) {
    return `Ta semaine Claude est à ${Math.round(week!.utilization * 100)} %${week!.resetsAt ? `, réinitialisation ${day.format(new Date(week!.resetsAt))}` : ""}.`;
  }
  return null;
}

/** Texte de coût et avertissement éventuel, pour l'affichage. Ne lève jamais. */
export function costInfo(k: CostKind): { text: string | null; warning: string | null } {
  const ai = aiEngine();
  let text: string | null = null;
  try {
    text = costText(estimateCost(k, loadTrendsConfig()), ai);
  } catch {
    /* configuration illisible : pas d'estimation */
  }
  // Le budget de session ne concerne que Claude.
  return { text, warning: ai?.label === "Claude" ? budgetWarning(readRateLimits()) : null };
}
