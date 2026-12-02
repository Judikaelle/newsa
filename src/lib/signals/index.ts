import { decodeEntities } from "../presse/rss";

/**
 * Signaux de tendance sans compte : ce que les gens cherchent (Google Trends),
 * ce que Google regroupe en une (Google News), ce qu'ils lisent (Wikipédia),
 * ce qui circule sur les réseaux ouverts (Bluesky, Mastodon).
 */

export type SignalId =
  | "presse" | "communautes" | "reddit" | "hackernews" | "gtrends" | "gnews" | "wiki" | "bluesky" | "mastodon"
  | TechSignalId;

/** Sources spécialisées (développeurs, applications, jeux) : elles nourrissent Tech et Jeux vidéo. */
export const TECH_SIGNALS = ["github", "huggingface", "lobsters", "devto", "producthunt", "steam"] as const;
export type TechSignalId = (typeof TECH_SIGNALS)[number];

/** Un sujet qui ne vient que de sources spécialisées reste hors de « Tout ». Pure, testée. */
export function isSpecializedOnly(signals: readonly SignalId[]): boolean {
  return signals.length > 0 && signals.every((s) => (TECH_SIGNALS as readonly string[]).includes(s));
}

export const SIGNAL_LABELS: Readonly<Record<SignalId, string>> = {
  presse: "Presse",
  communautes: "Reddit / HN",
  reddit: "Reddit",
  hackernews: "Hacker News",
  gtrends: "Google Trends",
  gnews: "Google News",
  wiki: "Wikipédia",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  github: "GitHub",
  huggingface: "Hugging Face",
  lobsters: "Lobsters",
  devto: "dev.to",
  producthunt: "Product Hunt",
  steam: "Steam",
};

export interface SignalItem {
  readonly signal: SignalId;
  readonly title: string;
  readonly url: string | null;
  /** Grandeur brute : recherches, vues, posts, rédactions… */
  readonly magnitude: number;
  /** Ce que la grandeur veut dire, en clair (« 2 000+ recherches »). */
  readonly detail: string;
  /** Contexte pour la fusion (titres d'articles liés, description). */
  readonly context: string[];
  /** Wikipédia : la page monte (absente ou bien plus basse la semaine précédente). */
  readonly rising?: boolean;
  /** Illustration fournie par la source, s'il y en a une. */
  readonly image?: string | null;
  /** Média d'origine quand le lien passe par un agrégateur (Google News). */
  readonly sourceName?: string;
  readonly sourceUrl?: string | null;
}

export interface SignalResult {
  readonly signal: SignalId;
  readonly ok: boolean;
  readonly items: SignalItem[];
  readonly error?: string;
}

const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";
const TIMEOUT_MS = 15_000;

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { "user-agent": UA, accept: "*/*" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

const nf = new Intl.NumberFormat("fr-FR");
const strip = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m?.[1] !== undefined ? strip(m[1]) : "";
};

// --- Google Trends ----------------------------------------------------------------

/** « 2 000+ » → 2000. */
export function parseTraffic(s: string): number {
  const n = Number(s.replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function parseGoogleTrends(xml: string): SignalItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => {
    const block = m[1] ?? "";
    const news = [...block.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/gi)].map((n) => n[1] ?? "");
    const traffic = parseTraffic(tag(block, "ht:approx_traffic"));
    return {
      signal: "gtrends" as const,
      title: tag(block, "title"),
      url: news.length ? tag(news[0]!, "ht:news_item_url") || null : null,
      magnitude: traffic,
      detail: `${nf.format(traffic)}+ recherches`,
      image: tag(block, "ht:picture") || null,
      context: news.slice(0, 3).map((n) => tag(n, "ht:news_item_title")).filter(Boolean),
    };
  }).filter((i) => i.title);
}

export async function googleTrends(geos: readonly string[], signal?: AbortSignal): Promise<SignalItem[]> {
  const lists = await Promise.all(
    geos.map(async (geo) => parseGoogleTrends(await (await get(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`, signal)).text())),
  );
  const seen = new Set<string>();
  return lists.flat().filter((i) => !seen.has(i.title.toLowerCase()) && seen.add(i.title.toLowerCase()));
}

// --- Google News (une) ---------------------------------------------------------------

export function parseGoogleNews(xml: string): SignalItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => {
    const block = m[1] ?? "";
    const source = tag(block, "source");
    const sourceUrl = block.match(/<source\s+url="([^"]+)"/i)?.[1] ?? null;
    const rawTitle = tag(block, "title");
    const title = source && rawTitle.endsWith(` - ${source}`) ? rawTitle.slice(0, -source.length - 3) : rawTitle;
    // La description est une liste HTML (encodée) des articles qui couvrent la même histoire.
    const desc = decodeEntities(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? "");
    const related = [...desc.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((l) => strip(l[1] ?? ""));
    const count = Math.max(1, related.length);
    return {
      signal: "gnews" as const,
      title,
      url: tag(block, "link") || null,
      magnitude: count,
      detail: `${count} article${count > 1 ? "s" : ""} liés`,
      context: related.slice(1, 4),
      ...(source ? { sourceName: source } : {}),
      ...(sourceUrl ? { sourceUrl: decodeEntities(sourceUrl) } : {}),
    };
  }).filter((i) => i.title);
}

export async function googleNews(edition: string, signal?: AbortSignal): Promise<SignalItem[]> {
  return parseGoogleNews(await (await get(`https://news.google.com/rss?${edition}`, signal)).text());
}

// --- Wikipédia : pages les plus vues, qui montent ------------------------------------

const WIKI_EXCLUDED = /^(Main_Page|Wikipédia:|Wikipedia:|Spécial:|Special:|Fichier:|File:|Portail:|Portal:|Aide:|Help:|Catégorie:|Category:|Modèle:|Template:|Utilisateur:|User:|Discussion:|Talk:|-$|Undefined$)/i;

const ymd = (d: Date) => `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;

async function wikiTop(lang: string, day: Date, signal?: AbortSignal): Promise<Array<{ article: string; views: number }>> {
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang}.wikipedia/all-access/${ymd(day)}`;
  const data = (await (await get(url, signal)).json()) as { items?: Array<{ articles?: Array<{ article: string; views: number }> }> };
  return data.items?.[0]?.articles ?? [];
}

/** Pages qui montent : vues d'hier comparées au même jour la semaine précédente. Pure, testée. */
export function risingWikiPages(
  lang: string,
  today: ReadonlyArray<{ article: string; views: number }>,
  weekBefore: ReadonlyArray<{ article: string; views: number }>,
  limit = 40,
): SignalItem[] {
  const before = new Map(weekBefore.map((a) => [a.article, a.views]));
  const floor = weekBefore.length ? (weekBefore[weekBefore.length - 1]?.views ?? 0) : 0;
  return today
    .filter((a) => !WIKI_EXCLUDED.test(a.article))
    .map((a) => {
      const prev = before.get(a.article);
      const ratio = prev ? a.views / prev : a.views / Math.max(1, floor);
      return { a, prev, rising: prev === undefined || ratio >= 2 };
    })
    .filter((x) => x.rising)
    .slice(0, limit)
    .map(({ a, prev }) => ({
      signal: "wiki" as const,
      title: a.article.replace(/_/g, " "),
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(a.article)}`,
      magnitude: a.views,
      detail: `${nf.format(a.views)} vues${prev ? ` (×${Math.round(a.views / prev)} en une semaine)` : ", absente du top la semaine d'avant"}`,
      context: [],
      rising: true,
    }));
}

export async function wikipedia(lang: string, signal?: AbortSignal): Promise<SignalItem[]> {
  // Les chiffres d'hier sont publiés dans la matinée (UTC) : on recule d'un jour si besoin.
  for (const back of [1, 2]) {
    const day = new Date(Date.now() - back * 86400_000);
    try {
      const [today, week] = await Promise.all([
        wikiTop(lang, day, signal),
        wikiTop(lang, new Date(day.getTime() - 7 * 86400_000), signal),
      ]);
      return risingWikiPages(lang, today, week);
    } catch (e) {
      if (back === 2 || !(e instanceof Error) || !e.message.includes("404")) throw e;
    }
  }
  return [];
}

// --- Bluesky ------------------------------------------------------------------------

export async function bluesky(signal?: AbortSignal): Promise<SignalItem[]> {
  const data = (await (await get("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25", signal)).json()) as {
    trends?: Array<{ displayName?: string; description?: string; link?: string; postCount?: number; category?: string }>;
  };
  return (data.trends ?? [])
    .filter((t) => t.displayName)
    .map((t) => ({
      signal: "bluesky" as const,
      title: t.displayName!,
      url: t.link ? `https://bsky.app${t.link}` : null,
      magnitude: t.postCount ?? 0,
      detail: `${nf.format(t.postCount ?? 0)} posts`,
      context: [t.description, t.category ? `catégorie : ${t.category}` : ""].filter((s): s is string => Boolean(s)),
    }));
}

// --- Mastodon : liens qui circulent ------------------------------------------------

export async function mastodon(instance: string, signal?: AbortSignal): Promise<SignalItem[]> {
  const base = instance.replace(/\/+$/, "");
  const data = (await (await get(`${base}/api/v1/trends/links?limit=20`, signal)).json()) as Array<{
    url?: string;
    title?: string;
    provider_name?: string;
    image?: string | null;
    history?: Array<{ uses?: string }>;
  }>;
  return (Array.isArray(data) ? data : [])
    .filter((l) => l.title && l.url)
    .map((l) => {
      const uses = Number(l.history?.[0]?.uses ?? 0) || 0;
      return {
        signal: "mastodon" as const,
        title: strip(l.title!),
        url: l.url!,
        magnitude: uses,
        detail: `${nf.format(uses)} partages${l.provider_name ? ` (${l.provider_name})` : ""}`,
        image: l.image ?? null,
        context: [],
      };
    });
}

/** Exécute un collecteur et capture son échec : un signal en panne n'arrête pas le relevé. */
export async function settleSignal(id: SignalId, run: () => Promise<SignalItem[]>): Promise<SignalResult> {
  try {
    return { signal: id, ok: true, items: await run() };
  } catch (e) {
    return { signal: id, ok: false, items: [], error: e instanceof Error ? (e.name === "TimeoutError" ? "délai dépassé" : e.message) : String(e) };
  }
}
