import fs from "node:fs";
import path from "node:path";
import { config } from "./config";
import type { RateLimits } from "./synth/claude-code";

/**
 * Dernières limites d'usage connues de l'abonnement Claude (session 5 h, semaine),
 * relevées à chaque appel de Newsa à Claude Code.
 */

export interface StoredLimits extends RateLimits {
  /** Quand la mesure a été faite. */
  readonly at: string;
}

const file = () => path.join(config().dataDir, "claude-limites.json");

export function saveRateLimits(limits: RateLimits, now: Date = new Date()): void {
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify({ ...limits, at: now.toISOString() }));
  } catch {
    /* sans importance */
  }
}

export function readRateLimits(): StoredLimits | null {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8")) as StoredLimits;
  } catch {
    return null;
  }
}
