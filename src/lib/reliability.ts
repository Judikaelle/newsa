import fs from "node:fs";
import path from "node:path";

/**
 * Registre de fiabilité de la presse (config/fiabilite.json, importé du registre de
 * Hyphe, lui-même issu du registre public de Vera). Il dit qu'une rédaction est
 * reconnue (référence, fact-checking, expert) ; il ne dit pas qu'elle a raison, et
 * l'absence d'un média n'est pas une preuve de non-fiabilité.
 */

export type Family = "reference" | "fact-checking" | "expert";

export interface RegistryEntry {
  readonly nom: string;
  readonly pays: string;
  readonly famille: Family;
}

export const FAMILY_LABELS: Readonly<Record<Family, string>> = {
  reference: "rédaction de référence",
  "fact-checking": "vérification des faits",
  expert: "institution experte",
};

let cache: Map<string, RegistryEntry> | null = null;

function registry(): Map<string, RegistryEntry> {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config", "fiabilite.json"), "utf8")) as {
      domaines?: Record<string, RegistryEntry>;
    };
    cache = new Map(Object.entries(raw.domaines ?? {}));
  } catch {
    cache = new Map();
  }
  return cache;
}

/** Entrée du registre pour une URL : le domaine ou l'un de ses parents (« www.lemonde.fr » → « lemonde.fr »). Pure si `reg` est fourni. */
export function lookupReliability(url: string | null | undefined, reg: ReadonlyMap<string, RegistryEntry> = registry()): RegistryEntry | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const entry = reg.get(parts.slice(i).join("."));
    if (entry) return entry;
  }
  return null;
}

/** Texte court pour une info-bulle ou un prompt : « Le Monde - Les Décodeurs (vérification des faits) ». */
export function reliabilityText(e: RegistryEntry): string {
  return `${e.nom} (${FAMILY_LABELS[e.famille]})`;
}
