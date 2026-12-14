import type { PressFeed } from "../trends/config";
import { parseFeed } from "./rss";

export interface PressArticle {
  readonly title: string;
  readonly url: string;
  readonly source: string;
  readonly published: string | null;
  readonly summary: string | null;
  readonly image?: string | null;
  readonly video?: boolean;
}

export interface FeedStatus {
  readonly nom: string;
  readonly ok: boolean;
  /** Articles retenus dans la fenêtre. */
  readonly count: number;
  readonly error?: string;
}

export interface PressCollection {
  readonly articles: PressArticle[];
  readonly feeds: FeedStatus[];
}

/** Nom du média d'un flux : champ « media » de la configuration, sinon le nom du flux. Pure, testée. */
export function mediaName(feed: Pick<PressFeed, "nom"> & { media?: string }): string {
  return feed.media?.trim() || feed.nom.trim();
}

const FETCH_TIMEOUT_MS = 15_000;
/** Au plus tant d'articles par flux : un flux bavard ne doit pas écraser les autres. */
const PER_FEED_MAX = 25;
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (lecteur RSS personnel)";

/** Décode selon le charset annoncé (en-tête HTTP ou déclaration XML), UTF-8 sinon. */
function decode(bytes: Uint8Array, contentType: string | null): string {
  const declared =
    contentType?.match(/charset\s*=\s*"?([\w-]+)/i)?.[1] ??
    new TextDecoder("iso-8859-1").decode(bytes.slice(0, 200)).match(/encoding\s*=\s*["']([\w-]+)["']/i)?.[1];
  try {
    return new TextDecoder(declared ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** « Titre - The Guardian » → « Titre » (flux Google News). Pure, testée. */
export const withoutMediaSuffix = (title: string): string => title.replace(/\s+-\s+[^-]+$/, "");

async function fetchFeed(feed: PressFeed, since: Date, signal?: AbortSignal): Promise<{ articles: PressArticle[]; status: FeedStatus }> {
  try {
    const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    const res = await fetch(feed.url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "follow",
      headers: {
        "user-agent": USER_AGENT,
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = decode(new Uint8Array(await res.arrayBuffer()), res.headers.get("content-type"));
    const viaGoogle = new URL(feed.url).hostname === "news.google.com";
    const excluded = feed.ecarter.map((c) => c.toLowerCase());
    const articles = parseFeed(xml, feed.url)
      .filter((e) => e.published && e.published >= since && e.published.getTime() <= Date.now() + 3600_000)
      .filter((e) => !e.categories.some((c) => excluded.includes(c.toLowerCase())))
      .sort((a, b) => (b.published?.getTime() ?? 0) - (a.published?.getTime() ?? 0))
      .slice(0, PER_FEED_MAX)
      .map((e) => ({
        // Flux Google News (sites qui bloquent leur propre flux) : titre suivi de « - Média », résumé = titre.
        ...(viaGoogle ? { title: withoutMediaSuffix(e.title), summary: null } : { title: e.title, summary: e.summary }),
        url: e.url,
        source: mediaName(feed),
        published: e.published?.toISOString() ?? null,
        image: e.image,
        ...(feed.format === "video" ? { video: true } : {}),
      }));
    return { articles, status: { nom: feed.nom, ok: true, count: articles.length } };
  } catch (e) {
    if (signal?.aborted) throw e;
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "délai dépassé" : e.message) : String(e);
    return { articles: [], status: { nom: feed.nom, ok: false, count: 0, error: msg } };
  }
}

/** Relève tous les flux en parallèle. Un flux en panne est signalé, jamais bloquant. */
export async function collectPress(feeds: readonly PressFeed[], windowHours: number, signal?: AbortSignal): Promise<PressCollection> {
  const since = new Date(Date.now() - windowHours * 3600_000);
  const results = await Promise.all(feeds.map((f) => fetchFeed(f, since, signal)));
  const seen = new Set<string>();
  const articles: PressArticle[] = [];
  for (const r of results) {
    for (const a of r.articles) {
      const key = a.url.replace(/[?#].*$/, "");
      if (seen.has(key)) continue;
      seen.add(key);
      articles.push(a);
    }
  }
  return { articles, feeds: results.map((r) => r.status) };
}

/** Données factices (NEWSA_MOCK=1) : trois histoires reprises par plusieurs flux. */
export function mockPress(feeds: readonly PressFeed[]): PressCollection {
  const names = feeds.length ? feeds.map((f) => f.nom) : ["Source A", "Source B", "Source C"];
  const now = Date.now();
  const stories = [
    ["Réforme des retraites : le Sénat adopte le texte", "Les sénateurs ont voté la réforme des retraites en première lecture"],
    ["Tempête Ciarán : 200 000 foyers privés d'électricité", "La tempête Ciarán a privé d'électricité des milliers de foyers"],
    ["Lancement réussi pour la fusée Ariane 6", "Ariane 6 a décollé de Kourou pour son vol inaugural"],
  ];
  const articles: PressArticle[] = [];
  stories.forEach(([a, b], s) => {
    names.slice(0, 3 - (s === 2 ? 1 : 0)).forEach((nom, i) => {
      articles.push({
        title: i % 2 ? (b ?? "") : (a ?? ""),
        url: `https://example.com/${s}/${i}`,
        source: nom,
        published: new Date(now - (s * 3 + i) * 3600_000).toISOString(),
        summary: null,
      });
    });
  });
  return { articles, feeds: names.map((nom) => ({ nom, ok: true, count: 3 })) };
}
