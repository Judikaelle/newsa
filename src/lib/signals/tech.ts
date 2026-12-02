import { decodeEntities } from "../presse/rss";
import type { SignalItem } from "./index";

/**
 * Signaux spécialisés, sans compte : ce qui monte chez les développeurs (GitHub, Hugging
 * Face, Lobsters, dev.to), les lancements d'applications (Product Hunt) et les jeux
 * (Steam). Ils alimentent les thèmes Tech et Jeux vidéo ; un sujet qui n'existe que là
 * n'apparaît pas dans « Tout » (voir isSpecializedOnly).
 */

const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";
const TIMEOUT_MS = 15_000;
const nf = new Intl.NumberFormat("fr-FR");
const strip = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { "user-agent": UA, accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

// --- GitHub : dépôts récents qui gagnent le plus d'étoiles -------------------------------

interface GhRepo {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  stargazers_count?: number;
  language?: string | null;
}

export function parseGithub(data: { items?: GhRepo[] }, limit = 10): SignalItem[] {
  return (data.items ?? [])
    .filter((r) => r.full_name && r.html_url)
    .slice(0, limit)
    .map((r) => ({
      signal: "github" as const,
      title: r.description ? `${r.full_name} : ${cut(r.description, 120)}` : r.full_name!,
      url: r.html_url!,
      magnitude: r.stargazers_count ?? 0,
      detail: `${nf.format(r.stargazers_count ?? 0)} étoiles en une semaine${r.language ? ` (${r.language})` : ""}`,
      context: r.description ? [r.description] : [],
    }));
}

export async function githubTrending(signal?: AbortSignal, now: Date = new Date()): Promise<SignalItem[]> {
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>${since}`)}&sort=stars&order=desc&per_page=15`;
  return parseGithub(await getJson(url, signal));
}

// --- Hugging Face : modèles d'IA en tendance ---------------------------------------------

interface HfModel {
  id?: string;
  likes?: number;
  trendingScore?: number;
  pipeline_tag?: string;
}

export function parseHuggingFace(data: HfModel[], limit = 8): SignalItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((m) => m.id)
    .slice(0, limit)
    .map((m) => ({
      signal: "huggingface" as const,
      title: m.pipeline_tag ? `${m.id} (${m.pipeline_tag})` : m.id!,
      url: `https://huggingface.co/${m.id}`,
      magnitude: m.likes ?? 0,
      detail: `${nf.format(m.likes ?? 0)} j'aime, score de tendance ${nf.format(m.trendingScore ?? 0)}`,
      context: [],
    }));
}

export async function huggingFaceTrending(signal?: AbortSignal): Promise<SignalItem[]> {
  return parseHuggingFace(await getJson("https://huggingface.co/api/models?sort=trendingScore&limit=8", signal));
}

// --- Lobsters : la une ---------------------------------------------------------------

interface LobstersStory {
  title?: string;
  url?: string;
  comments_url?: string;
  score?: number;
  comment_count?: number;
  tags?: string[];
}

export function parseLobsters(data: LobstersStory[], limit = 10): SignalItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((s) => s.title)
    .slice(0, limit)
    .map((s) => ({
      signal: "lobsters" as const,
      title: s.title!,
      url: s.url || s.comments_url || null,
      magnitude: s.score ?? 0,
      detail: `${nf.format(s.score ?? 0)} points, ${nf.format(s.comment_count ?? 0)} commentaires${s.tags?.length ? ` (${s.tags.join(", ")})` : ""}`,
      context: [],
    }));
}

export async function lobstersHottest(signal?: AbortSignal): Promise<SignalItem[]> {
  return parseLobsters(await getJson("https://lobste.rs/hottest.json", signal));
}

// --- dev.to : articles les plus appréciés des deux derniers jours ---------------------------

interface DevArticle {
  title?: string;
  url?: string;
  description?: string;
  public_reactions_count?: number;
  comments_count?: number;
  cover_image?: string | null;
}

export function parseDevto(data: DevArticle[], limit = 8): SignalItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((a) => a.title && a.url)
    .sort((a, b) => (b.public_reactions_count ?? 0) - (a.public_reactions_count ?? 0))
    .slice(0, limit)
    .map((a) => ({
      signal: "devto" as const,
      title: a.title!,
      url: a.url!,
      magnitude: a.public_reactions_count ?? 0,
      detail: `${nf.format(a.public_reactions_count ?? 0)} réactions, ${nf.format(a.comments_count ?? 0)} commentaires`,
      context: a.description ? [a.description] : [],
      image: a.cover_image ?? null,
    }));
}

export async function devtoTop(signal?: AbortSignal): Promise<SignalItem[]> {
  return parseDevto(await getJson("https://dev.to/api/articles?top=2&per_page=20", signal));
}

// --- Product Hunt : lancements du moment (flux Atom, sans votes) ----------------------------

export function parseProductHunt(xml: string, now: Date = new Date(), limit = 8): SignalItem[] {
  const out: SignalItem[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1] ?? "";
    const title = strip(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    const url = block.match(/<link[^>]*href="(https:\/\/www\.producthunt\.com\/[^"]+)"/i)?.[1] ?? null;
    const published = new Date(block.match(/<published>([^<]+)<\/published>/i)?.[1] ?? "");
    // Le flux mélange des produits anciens : on ne garde que ceux des trois derniers jours.
    if (!title || Number.isNaN(published.getTime()) || now.getTime() - published.getTime() > 3 * 86_400_000) continue;
    const pitch = strip(strip(block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ?? "")).replace(/\s*Discussion\s*\|\s*Link\s*$/, "");
    const rank = out.length;
    out.push({
      signal: "producthunt",
      title: pitch ? `${title} : ${cut(pitch, 100)}` : title,
      url,
      // Pas de votes dans le flux : l'ordre de la page sert de grandeur.
      magnitude: Math.max(1, limit - rank),
      detail: "lancé sur Product Hunt",
      context: pitch ? [pitch] : [],
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function productHunt(signal?: AbortSignal): Promise<SignalItem[]> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch("https://www.producthunt.com/feed", {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { "user-agent": UA, accept: "application/atom+xml" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseProductHunt(await res.text());
}

// --- Steam : jeux qui grimpent dans les plus joués, et meilleures ventes -------------------

interface SteamRank {
  rank: number;
  appid: number;
  last_week_rank?: number;
  peak_in_game?: number;
}

/** Jeux qui gagnent au moins 5 places (ou entrent) dans le top 100 des plus joués. Pure, testée. */
export function steamRisers(ranks: readonly SteamRank[], limit = 8): SteamRank[] {
  return ranks
    .filter((r) => !r.last_week_rank || r.last_week_rank - r.rank >= 5)
    .sort((a, b) => (b.last_week_rank ? b.last_week_rank - b.rank : 100) - (a.last_week_rank ? a.last_week_rank - a.rank : 100))
    .slice(0, limit);
}

interface SteamFeatured {
  top_sellers?: { items?: Array<{ id?: number; name?: string; header_image?: string }> };
}

/** Meilleures ventes, sans le matériel (Steam Deck…) ni les doublons. Pure, testée. */
export function steamTopSellers(data: SteamFeatured, limit = 6): Array<{ id: number; name: string; image: string | null }> {
  const seen = new Set<string>();
  const out: Array<{ id: number; name: string; image: string | null }> = [];
  for (const it of data.top_sellers?.items ?? []) {
    if (!it.id || !it.name || /^steam (deck|machine|controller|frame)\b/i.test(it.name)) continue;
    const base = it.name.replace(/\s*(commander|deluxe|ultimate|gold|premium|standard)?\s*edition$/i, "").trim().toLowerCase();
    if (seen.has(base)) continue;
    seen.add(base);
    out.push({ id: it.id, name: it.name, image: it.header_image ?? null });
    if (out.length >= limit) break;
  }
  return out;
}

async function steamName(appid: number, signal?: AbortSignal): Promise<string | null> {
  try {
    const d = await getJson<Record<string, { success?: boolean; data?: { name?: string } }>>(
      `https://store.steampowered.com/api/appdetails?appids=${appid}&filters=basic&l=french`,
      signal,
    );
    return d[String(appid)]?.data?.name ?? null;
  } catch {
    return null;
  }
}

export async function steam(signal?: AbortSignal): Promise<SignalItem[]> {
  const [played, featured] = await Promise.all([
    getJson<{ response?: { ranks?: SteamRank[] } }>("https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/", signal),
    getJson<SteamFeatured>("https://store.steampowered.com/api/featuredcategories?cc=fr&l=french", signal).catch(() => ({}) as SteamFeatured),
  ]);
  const risers = steamRisers(played.response?.ranks ?? []);
  const names = await Promise.all(risers.map((r) => steamName(r.appid, signal)));
  const items: SignalItem[] = risers.flatMap((r, i) =>
    names[i]
      ? [
          {
            signal: "steam" as const,
            title: names[i]!,
            url: `https://store.steampowered.com/app/${r.appid}/`,
            magnitude: r.peak_in_game ?? 0,
            detail: `${nf.format(r.peak_in_game ?? 0)} joueurs simultanés, ${r.last_week_rank ? `${r.last_week_rank}e → ${r.rank}e` : `entre au ${r.rank}e rang`} des plus joués`,
            context: [],
          },
        ]
      : [],
  );
  const known = new Set(items.map((i) => i.url));
  for (const [i, s] of steamTopSellers(featured).entries()) {
    const url = `https://store.steampowered.com/app/${s.id}/`;
    if (known.has(url)) continue;
    items.push({ signal: "steam", title: s.name, url, magnitude: Math.max(1, 6 - i) * 1000, detail: `${i + 1}e des meilleures ventes Steam`, context: [], image: s.image });
  }
  return items;
}
