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

const FOLLOWUPS = /^##\s+Pour aller plus loin\b.*$/im;

/**
 * Sépare la section « Pour aller plus loin » du brief : le texte sans elle, et ses
 * recherches proposées (3 au plus, nettoyées). Pure, testée.
 */
export function splitFollowups(md: string): { body: string; queries: string[] } {
  const m = FOLLOWUPS.exec(md);
  if (!m) return { body: md, queries: [] };
  const after = md.slice(m.index + m[0].length);
  const end = after.search(/^#{1,2}\s/m);
  const section = end < 0 ? after : after.slice(0, end);
  const queries = section
    .split("\n")
    .map((l) => l.match(/^\s*[-*\d.)]+\s+(.+)$/)?.[1] ?? "")
    .map((q) => q.replace(/[*_`"«»]/g, "").replace(/\s+/g, " ").trim())
    .filter((q) => q.length >= 2 && q.length <= 80)
    .slice(0, 3);
  const body = (md.slice(0, m.index) + (end < 0 ? "" : after.slice(end))).trimEnd();
  return { body, queries };
}

/** Le paragraphe « En bref » d'un brief, sans le libellé (pour un aperçu). Pure, testée. */
export function leadOf(md: string): string | null {
  const para = md.split(/\n\s*\n/).find((p) => /^\s*\*\*En bref\*\*/i.test(p));
  if (!para) return null;
  return para.replace(/^\s*\*\*En bref\*\*\s*[—:-]?\s*/i, "").trim() || null;
}
