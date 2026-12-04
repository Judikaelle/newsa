import type { RadarItem, RadarSource } from "./radar";

/**
 * « En discussion » : un dépôt, un modèle ou un jeu du Radar dont on parle sur
 * Hacker News ou Lobsters. Rapprochement par le lien (pas par le nom, trop ambigu).
 */

export interface Discussion {
  readonly site: "Hacker News" | "Lobsters";
  readonly url: string;
  readonly points: number;
  readonly comments: number;
}

const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";

/**
 * Clé de rapprochement d'un lien : le dépôt GitHub (owner/repo), le modèle Hugging Face,
 * le jeu Steam, sinon l'adresse sans protocole, « www », paramètres ni barre finale. Pure, testée.
 */
export function linkKey(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "github.com" && parts.length >= 2) return `github.com/${parts[0]}/${parts[1]!.replace(/\.git$/, "")}`.toLowerCase();
  if (host === "huggingface.co" && parts.length >= 2) {
    const [a, b, c] = parts;
    return (a === "spaces" || a === "datasets") && c ? `huggingface.co/${a}/${b}/${c}`.toLowerCase() : `huggingface.co/${a}/${b}`.toLowerCase();
  }
  if (host === "store.steampowered.com" && parts[0] === "app" && parts[1]) return `steam/${parts[1]}`;
  if (host === "producthunt.com" && parts[0] === "products" && parts[1]) return `producthunt.com/products/${parts[1]}`.toLowerCase();
  const path = u.pathname.replace(/\/+$/, "");
  return `${host}${path}`.toLowerCase();
}

interface HnHit {
  objectID?: string;
  url?: string;
  points?: number;
  num_comments?: number;
}

interface LobstersStory {
  url?: string;
  comments_url?: string;
  score?: number;
  comment_count?: number;
}

/** Index lien → discussions (la plus commentée d'abord). Pure, testée. */
export function buildIndex(hn: readonly HnHit[], lobsters: readonly LobstersStory[]): Map<string, Discussion[]> {
  const index = new Map<string, Discussion[]>();
  const add = (link: string | undefined, d: Discussion) => {
    const key = link ? linkKey(link) : null;
    if (!key) return;
    const list = index.get(key) ?? [];
    if (!list.some((x) => x.url === d.url)) list.push(d);
    index.set(key, list.sort((a, b) => b.comments - a.comments));
  };
  for (const h of hn) {
    if (!h.objectID) continue;
    add(h.url, { site: "Hacker News", url: `https://news.ycombinator.com/item?id=${h.objectID}`, points: h.points ?? 0, comments: h.num_comments ?? 0 });
  }
  for (const s of lobsters) {
    if (!s.comments_url) continue;
    add(s.url, { site: "Lobsters", url: s.comments_url, points: s.score ?? 0, comments: s.comment_count ?? 0 });
  }
  return index;
}

/** Discussions d'un élément du Radar (pas sur lui-même : un lien Lobsters n'est pas « discuté sur Lobsters »). */
export function discussionsFor(index: ReadonlyMap<string, Discussion[]>, item: Pick<RadarItem, "url" | "discussionUrl">): Discussion[] {
  const key = linkKey(item.url);
  return key ? (index.get(key) ?? []).filter((d) => d.url !== item.discussionUrl).slice(0, 2) : [];
}

const DOMAIN: Readonly<Record<RadarSource, string | null>> = {
  github: "github.com",
  ollama: "ollama.com",
  huggingface: "huggingface.co",
  papers: "huggingface.co",
  flathub: "flathub.org",
  steam: "store.steampowered.com",
  producthunt: "producthunt.com",
  lobsters: null,
  jdh: null,
};

async function json<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const TTL_MS = 30 * 60_000;
const g = globalThis as unknown as { __newsaRadarTalk?: Map<string, { at: number; index: Map<string, Discussion[]> }> };
const cache = () => (g.__newsaRadarTalk ??= new Map());

/**
 * Index des discussions récentes pour une source : Hacker News (liens vers le site de la
 * source sur 30 jours, ou les plus populaires pour Lobsters) et la une de Lobsters.
 * Gardé 30 minutes. Ne lève jamais.
 */
export async function discussionIndex(source: RadarSource): Promise<Map<string, Discussion[]>> {
  const hit = cache().get(source);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.index;
  const since = Math.floor(Date.now() / 1000) - 30 * 86_400;
  const domain = DOMAIN[source];
  const params = new URLSearchParams({ tags: "story", hitsPerPage: "1000" });
  if (domain) {
    params.set("query", domain);
    params.set("restrictSearchableAttributes", "url");
    params.set("numericFilters", `created_at_i>${since},points>=5`);
  } else {
    params.set("numericFilters", `created_at_i>${since},points>=20`);
  }
  const [hn, lobsters] = await Promise.all([
    json<{ hits?: HnHit[] }>(`https://hn.algolia.com/api/v1/search?${params.toString()}`),
    source === "lobsters" ? Promise.resolve(null) : json<LobstersStory[]>("https://lobste.rs/hottest.json"),
  ]);
  const index = buildIndex(hn?.hits ?? [], Array.isArray(lobsters) ? lobsters : []);
  cache().set(source, { at: Date.now(), index });
  return index;
}
