import { decodeEntities } from "./rss";
import { collectPress, mockPress, type PressArticle } from "./releve";
import { config } from "../config";
import { significantWords } from "./regroupement";
import { loadTrendsConfig } from "../trends/config";

/**
 * Presse sur un sujet précis : la recherche Google News (des milliers de rédactions,
 * sans compte) et les flux de Newsa filtrés par le sujet. Complète la recherche du
 * moteur, centrée sur les réseaux.
 */

export interface PressHit extends PressArticle {
  /** Site du média (Google News masque l'adresse de l'article derrière une redirection). */
  readonly sourceUrl: string | null;
}

const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";
const MAX_HITS = 40;

const strip = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** Articles d'une réponse RSS de la recherche Google News. Pure, testée. */
export function parseNewsSearch(xml: string): PressHit[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .map((m) => {
      const b = m[1] ?? "";
      const sourceTag = b.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/i);
      const source = sourceTag ? strip(sourceTag[2] ?? "") : "";
      const rawTitle = strip(b.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const title = source && rawTitle.endsWith(` - ${source}`) ? rawTitle.slice(0, -source.length - 3) : rawTitle;
      const date = new Date(strip(b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? ""));
      return {
        title,
        url: strip(b.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? ""),
        source: source || "Google News",
        sourceUrl: sourceTag?.[1] ? decodeEntities(sourceTag[1]) : null,
        published: Number.isNaN(date.getTime()) ? null : date.toISOString(),
        summary: null,
      };
    })
    .filter((h) => h.title && h.url);
}

const EDITIONS: ReadonlyArray<string> = ["hl=fr&gl=FR&ceid=FR:fr", "hl=en-US&gl=US&ceid=US:en"];

async function googleNewsSearch(query: string, days: number, edition: string, signal?: AbortSignal): Promise<PressHit[]> {
  const q = encodeURIComponent(`${query} when:${Math.min(Math.max(1, days), 90)}d`);
  // Google limite parfois la cadence (HTTP 429) : une seconde tentative après une courte pause.
  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(15_000);
    const res = await fetch(`https://news.google.com/rss/search?q=${q}&${edition}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { "user-agent": UA },
    });
    if (res.ok) return parseNewsSearch(await res.text());
    if (res.status !== 429 || attempt >= 1) throw new Error(`Google News HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2500));
  }
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Un article des flux parle-t-il du sujet ? Tous les mots significatifs de la requête doivent y être. Pure, testée. */
export function articleMatches(query: string, a: Pick<PressArticle, "title" | "summary">): boolean {
  const words = [...significantWords(query)];
  const text = norm(`${a.title} ${a.summary ?? ""}`);
  if (!words.length) {
    const q = norm(query.trim()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return q.length >= 2 && new RegExp(`(^|[^a-z0-9])${q}([^a-z0-9]|$)`).test(text);
  }
  const tw = significantWords(text);
  return words.every((w) => tw.has(w));
}

/**
 * Presse sur un sujet : Google News (éditions française et internationale) et les
 * flux de Newsa. Dédoublonnée, la plus récente d'abord. Un échec partiel est toléré.
 */
export async function searchPress(query: string, days: number, signal?: AbortSignal): Promise<{ hits: PressHit[]; errors: string[] }> {
  if (config().mock) {
    // Mode démo : articles factices, aucun appel réseau.
    return { hits: mockPress([]).articles.map((a) => ({ ...a, sourceUrl: null })), errors: [] };
  }
  const errors: string[] = [];
  const feeds = (() => {
    try {
      return loadTrendsConfig().presse.filter((f) => f.theme === "tout" || f.zone === "france");
    } catch {
      return [];
    }
  })();
  const [gn, own] = await Promise.all([
    // Éditions l'une après l'autre (plus doux pour la limite de cadence de Google).
    (async () => {
      const out: PromiseSettledResult<PressHit[]>[] = [];
      for (const e of EDITIONS) out.push(await googleNewsSearch(query, days, e, signal).then((v) => ({ status: "fulfilled" as const, value: v }), (reason: unknown) => ({ status: "rejected" as const, reason })));
      return out;
    })(),
    collectPress(feeds, days * 24, signal).catch((e: unknown) => {
      errors.push(`flux : ${e instanceof Error ? e.message : e}`);
      return { articles: [], feeds: [] };
    }),
  ]);
  const hits: PressHit[] = [];
  for (const r of gn) {
    if (r.status === "fulfilled") hits.push(...r.value);
    else errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
  }
  for (const a of own.articles) if (articleMatches(query, a)) hits.push({ ...a, sourceUrl: null });

  const seen = new Set<string>();
  const deduped = hits.filter((h) => {
    const key = norm(h.title).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  deduped.sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  return { hits: deduped.slice(0, MAX_HITS), errors };
}
