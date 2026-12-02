/** Aides à la lecture d'un brief : identifiants de titres, sommaire, temps de lecture. */

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "section"
  );
}

/** Titres de niveau 2 du brief, pour le sommaire. Pure, testée. */
export function tableOfContents(md: string): Array<{ id: string; label: string }> {
  return md
    .split("\n")
    .filter((l) => /^##\s+\S/.test(l))
    .map((l) => l.replace(/^##\s+/, "").replace(/[*_`]/g, "").trim())
    .map((label) => ({ id: slugify(label), label }));
}

/** Minutes de lecture (230 mots par minute, au moins 1). Pure, testée. */
export function readingMinutes(md: string): number {
  const words = md.replace(/\]\([^)]*\)/g, "]").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}
