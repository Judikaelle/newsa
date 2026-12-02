import { config } from "../config";

/**
 * Courbe d'attention : vues quotidiennes de l'article Wikipédia d'un sujet sur 30 jours
 * (API publique Wikimedia, sans compte). Mise en cache quelques heures en mémoire.
 */

const UA = "Newsa/0.1 (veille personnelle ; app locale)";
const TTL_MS = 6 * 3600_000;
const cache = new Map<string, { at: number; value: Attention | null }>();

export interface Attention {
  readonly lang: string;
  readonly article: string;
  readonly url: string;
  /** Du plus ancien au plus récent. */
  readonly days: ReadonlyArray<{ date: string; views: number }>;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Meilleur article pour une requête (recherche Wikipédia). */
async function findArticle(query: string, lang: string): Promise<string | null> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=${encodeURIComponent(query)}`;
  const data = await getJson<{ query?: { search?: Array<{ title: string }> } }>(url);
  return data?.query?.search?.[0]?.title ?? null;
}

const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

/** Vues quotidiennes d'un article. Pure à partir de la réponse : `parseDailyViews`, testée. */
export function parseDailyViews(data: unknown): Array<{ date: string; views: number }> {
  const items = (data as { items?: Array<{ timestamp?: string; views?: number }> } | null)?.items ?? [];
  return items
    .filter((i) => i.timestamp && typeof i.views === "number")
    .map((i) => ({ date: `${i.timestamp!.slice(0, 4)}-${i.timestamp!.slice(4, 6)}-${i.timestamp!.slice(6, 8)}`, views: i.views! }));
}

/**
 * Courbe d'attention d'un sujet. `article` (titre exact, par ex. issu d'une preuve
 * Wikipédia) est prioritaire ; sinon on cherche le meilleur article pour `query`,
 * dans les langues données, dans l'ordre. Ne lève jamais.
 */
export async function attentionFor(query: string, langs: readonly string[], article?: { lang: string; title: string }): Promise<Attention | null> {
  if (config().mock) return null; // mode démo : aucun appel réseau
  const key = `${article ? `${article.lang}:${article.title}` : ""}|${query}|${langs.join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const end = new Date(Date.now() - 86400_000);
  const start = new Date(end.getTime() - 29 * 86400_000);
  const candidates: Array<{ lang: string; title: string }> = article ? [article] : [];
  if (!article) {
    for (const lang of langs) {
      const title = await findArticle(query, lang);
      if (title) candidates.push({ lang, title });
    }
  }
  let value: Attention | null = null;
  for (const c of candidates) {
    const slug = encodeURIComponent(c.title.replace(/ /g, "_"));
    const data = await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${c.lang}.wikipedia/all-access/user/${slug}/daily/${ymd(start)}/${ymd(end)}`);
    const days = parseDailyViews(data);
    if (days.length >= 5) {
      value = { lang: c.lang, article: c.title, url: `https://${c.lang}.wikipedia.org/wiki/${slug}`, days };
      break;
    }
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Tendance de la courbe : dernière semaine comparée aux trois précédentes. Pure, testée. */
export function attentionTrend(days: ReadonlyArray<{ views: number }>): { ratio: number; label: string } {
  const last = days.slice(-7);
  const before = days.slice(0, -7);
  const avg = (a: ReadonlyArray<{ views: number }>) => (a.length ? a.reduce((s, d) => s + d.views, 0) / a.length : 0);
  const ratio = avg(before) > 0 ? avg(last) / avg(before) : avg(last) > 0 ? Infinity : 1;
  const label =
    ratio === Infinity ? "intérêt tout neuf" : ratio >= 3 ? `intérêt ×${Math.round(ratio)} cette semaine` : ratio >= 1.3 ? "intérêt en hausse" : ratio <= 0.7 ? "intérêt en baisse" : "intérêt stable";
  return { ratio, label };
}
