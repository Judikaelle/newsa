/**
 * Lecture minimale des flux RSS 2.0, RSS 1.0 (RDF) et Atom, sans dépendance.
 * Inspirée du lecteur de la Revue de Hyphe.
 */

export interface FeedEntry {
  readonly title: string;
  readonly url: string;
  readonly published: Date | null;
  readonly summary: string | null;
  readonly categories: string[];
  /** Illustration déclarée par le flux (enclosure, media:content, première image). */
  readonly image: string | null;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  laquo: "«",
  raquo: "»",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  agrave: "à",
  acirc: "â",
  ccedil: "ç",
  ocirc: "ô",
  ucirc: "û",
  ugrave: "ù",
  icirc: "î",
  iuml: "ï",
  euml: "ë",
  oelig: "œ",
  Eacute: "É",
  Agrave: "À",
  Ccedil: "Ç",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code] ?? m;
  });
}

function clean(raw: string): string {
  let text = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Deux passes : certains flux encodent leur HTML (&lt;p&gt;…).
  for (let i = 0; i < 2; i++) text = decodeEntities(text.replace(/<[^>]+>/g, " "));
  return text.replace(/\s+/g, " ").trim();
}

function tag(block: string, ...names: string[]): string | null {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
    if (m?.[1] !== undefined) {
      const value = clean(m[1]);
      if (value) return value;
    }
  }
  return null;
}

/** Lien absolu en http(s), résolu par rapport à l'adresse du flux ; sinon null. */
function webUrl(href: string, base?: string): string | null {
  try {
    const u = new URL(href, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function link(block: string, base?: string): string | null {
  const text = tag(block, "link");
  if (text && /^https?:\/\//i.test(text)) return text;
  for (const m of block.matchAll(/<link\b([^>]*)\/?>/gi)) {
    const attrs = m[1] ?? "";
    if (/rel\s*=\s*["'](?!alternate)/i.test(attrs)) continue;
    const href = attrs.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    const url = href ? webUrl(decodeEntities(href), base) : null;
    if (url) return url;
  }
  const guid = tag(block, "guid");
  return guid && /^https?:\/\//i.test(guid) ? guid : null;
}

function date(block: string): Date | null {
  const raw = tag(block, "pubDate", "published", "updated", "dc:date");
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function categories(block: string): string[] {
  const rss = [...block.matchAll(/<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi)].map((m) => clean(m[1] ?? ""));
  const atom = [...block.matchAll(/<category\b([^>]*?)\/?>/gi)]
    .map((m) => m[1]?.match(/term\s*=\s*["']([^"']+)["']/i)?.[1])
    .filter((t): t is string => Boolean(t))
    .map((t) => decodeEntities(t).trim());
  return [...new Set([...rss, ...atom].filter(Boolean))];
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i;

function image(block: string): string | null {
  const enclosure = block.match(/<enclosure\b([^>]*)>/i)?.[1];
  if (enclosure) {
    const url = enclosure.match(/url\s*=\s*["']([^"']+)["']/i)?.[1];
    const type = enclosure.match(/type\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    if (url && (type.startsWith("image/") || (!type && IMAGE_EXT.test(url)))) return decodeEntities(url);
  }
  for (const name of ["media:content", "media:thumbnail"]) {
    const attrs = block.match(new RegExp(`<${name}\\b([^>]*)>`, "i"))?.[1];
    const url = attrs?.match(/url\s*=\s*["']([^"']+)["']/i)?.[1];
    if (url && (IMAGE_EXT.test(url) || /medium\s*=\s*["']image/i.test(attrs ?? "") || name === "media:thumbnail")) return decodeEntities(url);
  }
  const inText = decodeEntities(block).match(/<img\b[^>]*\bsrc\s*=\s*["'](https?:[^"']+)["']/i)?.[1];
  return inText ?? null;
}

const SUMMARY_MAX = 300;

export function parseFeed(xml: string, feedUrl?: string): FeedEntry[] {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2] ?? "");
  const out: FeedEntry[] = [];
  for (const block of blocks) {
    const title = tag(block, "title");
    const url = link(block, feedUrl);
    if (!title || !url) continue;
    const summary = tag(block, "description", "summary", "content");
    out.push({
      title,
      url,
      published: date(block),
      summary: summary ? summary.slice(0, SUMMARY_MAX) : null,
      categories: categories(block),
      image: image(block),
    });
  }
  return out;
}
