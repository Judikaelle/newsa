import { significantWords } from "../presse/regroupement";
import type { SignalId } from "../signals";
import type { Evidence } from "./fusion";

/**
 * Propagation d'un sujet (inspirée de Visibrain) : par où il est entré, s'il a gagné
 * des signaux, et s'il a franchi la frontière entre zones. Tout se déduit des
 * relevés déjà enregistrés.
 */

export type SignalFamily = "reseaux" | "presse" | "attention";

export const FAMILY: Readonly<Record<SignalId, SignalFamily>> = {
  reddit: "reseaux",
  hackernews: "reseaux",
  bluesky: "reseaux",
  mastodon: "reseaux",
  communautes: "reseaux",
  presse: "presse",
  gnews: "presse",
  gtrends: "attention",
  wiki: "attention",
  github: "reseaux",
  huggingface: "reseaux",
  lobsters: "reseaux",
  devto: "reseaux",
  producthunt: "reseaux",
  steam: "attention",
};

export interface Propagation {
  /** Signaux dans l'ordre d'arrivée, avec le relevé où ils sont apparus. */
  readonly entries: ReadonlyArray<{ signal: SignalId; at: string }>;
  /** « Des réseaux vers la presse » ou l'inverse ; null si rien de net. */
  readonly path: "reseaux-presse" | "presse-reseaux" | null;
  /** Signaux gagnés depuis la première apparition. */
  readonly gained: number;
}

/** Calcule la propagation à partir des apparitions (ancienne → récente). Pure, testée. */
export function propagationOf(appearances: ReadonlyArray<{ at: string; signals: readonly SignalId[] }>): Propagation {
  const entries: Array<{ signal: SignalId; at: string }> = [];
  const seen = new Set<SignalId>();
  for (const a of appearances) {
    for (const s of a.signals) {
      if (!seen.has(s)) {
        seen.add(s);
        entries.push({ signal: s, at: a.at });
      }
    }
  }
  const first = new Set(appearances[0]?.signals ?? []);
  const fam = (set: Iterable<SignalId>) => new Set([...set].map((s) => FAMILY[s]));
  const firstFam = fam(first);
  const nowFam = fam(seen);
  let path: Propagation["path"] = null;
  if (appearances.length > 1) {
    if (firstFam.has("reseaux") && !firstFam.has("presse") && nowFam.has("presse")) path = "reseaux-presse";
    else if (firstFam.has("presse") && !firstFam.has("reseaux") && nowFam.has("reseaux")) path = "presse-reseaux";
  }
  return { entries, path, gained: seen.size - first.size };
}

export const PATH_LABELS: Readonly<Record<NonNullable<Propagation["path"]>, string>> = {
  "reseaux-presse": "Des réseaux vers la presse",
  "presse-reseaux": "De la presse vers les réseaux",
};

// --- Passage entre zones -------------------------------------------------------------

const urlsOf = (evidence: readonly Evidence[]) =>
  new Set(
    evidence
      .flatMap((e) => [e.url, ...(e.links ?? []).map((l) => l.url)])
      .filter((u): u is string => Boolean(u))
      .map((u) => u.replace(/[?#].*$/, "")),
  );

/**
 * Le même sujet dans une autre zone : une lecture en commun (même article, même page
 * Wikipédia) ou au moins deux mots significatifs communs dans le nom. Pure, testée.
 */
export function sameStory(a: { name: string; evidence: readonly Evidence[] }, b: { name: string; evidence: readonly Evidence[] }): boolean {
  const ua = urlsOf(a.evidence);
  for (const u of urlsOf(b.evidence)) if (ua.has(u)) return true;
  const wa = significantWords(a.name);
  let shared = 0;
  for (const w of significantWords(b.name)) if (wa.has(w)) shared++;
  return shared >= 2;
}
