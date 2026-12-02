import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../config";
import type { SignalItem } from "./index";
import { recordUsage } from "../usage";

/**
 * Reddit et Hacker News en direct pour le tableau de bord.
 * - Reddit : reddit.com bloque l'accès sans compte depuis certaines connexions ; on passe
 *   par ScrapeCreators (clé du moteur, 1 crédit par subreddit et par relevé).
 * - Hacker News : API publique d'Algolia, gratuite.
 */

const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";
const nf = new Intl.NumberFormat("fr-FR");

/** La clé ScrapeCreators : environnement, sinon le fichier du moteur. Jamais journalisée. */
export function scrapeCreatorsKey(): string | null {
  if (process.env.SCRAPECREATORS_API_KEY?.trim()) return process.env.SCRAPECREATORS_API_KEY.trim();
  try {
    const env = fs.readFileSync(path.join(os.homedir(), ".config", "last30days", ".env"), "utf8");
    const line = env.split("\n").find((l) => l.startsWith("SCRAPECREATORS_API_KEY="));
    const value = line?.slice("SCRAPECREATORS_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
    return value || null;
  } catch {
    return null;
  }
}

/** Crédits ScrapeCreators restants, d'après la dernière réponse (affichés dans Réglages). */
export interface CreditsInfo {
  readonly remaining: number;
  readonly at: string;
}

function creditsFile(): string {
  return path.join(config().dataDir, "scrapecreators.json");
}

export function readCredits(): CreditsInfo | null {
  try {
    return JSON.parse(fs.readFileSync(creditsFile(), "utf8")) as CreditsInfo;
  } catch {
    return null;
  }
}

function saveCredits(remaining: number): void {
  try {
    fs.mkdirSync(path.dirname(creditsFile()), { recursive: true });
    fs.writeFileSync(creditsFile(), JSON.stringify({ remaining, at: new Date().toISOString() }));
  } catch {
    /* sans importance */
  }
}

interface RedditPost {
  title?: string;
  score?: number;
  num_comments?: number;
  created_utc?: number;
  permalink?: string;
  subreddit?: string;
  selftext?: string;
  stickied?: boolean;
}

const MAX_AGE_HOURS = 36;

/** Posts récents classés par vitesse (votes par heure). Pure, testée. */
export function hotPostsToItems(posts: readonly RedditPost[], now: number = Date.now(), limit = 25): SignalItem[] {
  return posts
    .filter((p) => p.title && p.permalink && !p.stickied && p.created_utc)
    .map((p) => {
      const ageH = Math.max(1, (now / 1000 - p.created_utc!) / 3600);
      return { p, ageH, velocity: (p.score ?? 0) / ageH };
    })
    .filter((x) => x.ageH <= MAX_AGE_HOURS && (x.p.score ?? 0) >= 20)
    .sort((a, b) => b.velocity - a.velocity)
    .slice(0, limit)
    .map(({ p }) => ({
      signal: "reddit" as const,
      title: p.title!,
      url: `https://www.reddit.com${p.permalink}`,
      magnitude: p.score ?? 0,
      detail: `${nf.format(p.score ?? 0)} votes, ${nf.format(p.num_comments ?? 0)} commentaires (r/${p.subreddit ?? "?"})`,
      context: p.selftext ? [p.selftext.slice(0, 160)] : [],
    }));
}

export async function redditHot(subreddits: readonly string[], signal?: AbortSignal): Promise<SignalItem[]> {
  const key = scrapeCreatorsKey();
  if (!key) throw new Error("clé ScrapeCreators absente (voir Réglages)");
  const subs = subreddits.filter((s) => /^[A-Za-z0-9_]{2,21}$/.test(s));
  const settled = await Promise.allSettled(
    subs.map(async (sub) => {
      const timeout = AbortSignal.timeout(30_000);
      const res = await fetch(`https://api.scrapecreators.com/v1/reddit/subreddit?subreddit=${encodeURIComponent(sub)}&sort=hot`, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { "x-api-key": key, "user-agent": UA },
      });
      if (res.status === 402) throw new Error("crédits ScrapeCreators épuisés");
      if (!res.ok) throw new Error(`r/${sub} : ScrapeCreators HTTP ${res.status}`);
      const data = (await res.json()) as { posts?: RedditPost[]; credits_remaining?: number; credits_charged?: number };
      if (typeof data.credits_remaining === "number") saveCredits(data.credits_remaining);
      recordUsage({ service: "scrapecreators", purpose: `Reddit r/${sub}`, units: data.credits_charged ?? 1, ok: true });
      return data.posts ?? [];
    }),
  );
  const ok = settled.filter((r): r is PromiseFulfilledResult<RedditPost[]> => r.status === "fulfilled");
  // Un subreddit en panne n'empêche pas les autres ; échec seulement si tous échouent.
  if (!ok.length && settled.length) throw (settled[0] as PromiseRejectedResult).reason;
  return hotPostsToItems(ok.flatMap((r) => r.value));
}

interface HnHit {
  title?: string;
  url?: string | null;
  points?: number;
  num_comments?: number;
  objectID?: string;
}

export async function hackerNewsFront(signal?: AbortSignal): Promise<SignalItem[]> {
  const timeout = AbortSignal.timeout(15_000);
  const res = await fetch("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30", {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { "user-agent": UA },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { hits?: HnHit[] };
  return (data.hits ?? [])
    .filter((h) => h.title)
    .map((h) => ({
      signal: "hackernews" as const,
      title: h.title!,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      magnitude: h.points ?? 0,
      detail: `${nf.format(h.points ?? 0)} points, ${nf.format(h.num_comments ?? 0)} commentaires`,
      context: [],
    }));
}
