/** Motif de surlignage : mots entiers, sans tenir compte de la casse. Pure, testée. */
export function highlightPattern(terms: readonly string[]): RegExp | null {
  const clean = terms.map((t) => t.trim()).filter((t) => t.length >= 2);
  if (!clean.length) return null;
  const alt = clean
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(${alt})(?![\\p{L}\\p{N}])`, "giu");
}
