import { db } from "./db";
import type { RadarItem, RadarSource } from "./radar";

/**
 * Ce que le Radar garde en local : les listes déjà vues (pour « nouveau depuis ta
 * dernière visite ») et les favoris « À regarder », avec l'historique des étoiles GitHub.
 */

// --- Déjà vu --------------------------------------------------------------------------

export interface SeenState {
  /** Ce qui était là à la visite précédente : la référence du « nouveau ». */
  readonly base: readonly string[];
  /** Ce qui est là à cette visite. */
  readonly last: readonly string[];
  readonly at: string;
}

/** Une nouvelle visite commence après 30 minutes sans regarder cette liste. */
const VISIT_GAP_MS = 30 * 60_000;

/**
 * État suivant et éléments nouveaux. Première visite : rien n'est « nouveau »
 * (sinon tout le serait). Pure, testée.
 */
export function nextSeen(prev: SeenState | null, urls: readonly string[], now: Date = new Date()): { state: SeenState; fresh: Set<string> } {
  if (!prev) return { state: { base: urls, last: urls, at: now.toISOString() }, fresh: new Set() };
  const newVisit = now.getTime() - new Date(prev.at).getTime() >= VISIT_GAP_MS;
  const base = newVisit ? prev.last : prev.base;
  const last = newVisit ? urls : [...new Set([...prev.last, ...urls])];
  const known = new Set(base);
  return { state: { base, last, at: newVisit ? now.toISOString() : prev.at }, fresh: new Set(urls.filter((u) => !known.has(u))) };
}

const seenKey = (listKey: string) => `radar:vu:${listKey}`;

/** Marque la liste comme vue et renvoie ce qui est nouveau depuis la visite précédente. Ne lève jamais. */
export function markSeen(listKey: string, items: readonly RadarItem[]): Set<string> {
  try {
    const row = db().prepare(`SELECT value FROM prefs WHERE key = ?`).get(seenKey(listKey)) as { value: string } | undefined;
    const { state, fresh } = nextSeen(row ? (JSON.parse(row.value) as SeenState) : null, items.map((i) => i.url));
    db()
      .prepare(`INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .run(seenKey(listKey), JSON.stringify(state));
    return fresh;
  } catch {
    return new Set();
  }
}

// --- Favoris ---------------------------------------------------------------------------

export interface StarPoint {
  readonly at: string;
  readonly stars: number;
}

export interface RadarFavorite {
  readonly url: string;
  readonly source: RadarSource;
  readonly title: string;
  readonly description: string | null;
  readonly image: string | null;
  readonly metric: string | null;
  readonly addedAt: string;
  readonly stars: readonly StarPoint[];
}

interface Row {
  url: string;
  source: string;
  title: string;
  description: string | null;
  image: string | null;
  metric: string | null;
  added_at: string;
  stars_json: string;
}

const fromRow = (r: Row): RadarFavorite => ({
  url: r.url,
  source: r.source as RadarSource,
  title: r.title,
  description: r.description,
  image: r.image,
  metric: r.metric,
  addedAt: r.added_at,
  stars: JSON.parse(r.stars_json) as StarPoint[],
});

export function listFavorites(): RadarFavorite[] {
  return (db().prepare(`SELECT * FROM radar_favorites ORDER BY added_at DESC`).all() as unknown as Row[]).map(fromRow);
}

export function favoriteUrls(): Set<string> {
  return new Set((db().prepare(`SELECT url FROM radar_favorites`).all() as Array<{ url: string }>).map((r) => r.url));
}

export function addFavorite(f: Omit<RadarFavorite, "addedAt" | "stars">, now: Date = new Date()): void {
  db()
    .prepare(
      `INSERT INTO radar_favorites (url, source, title, description, image, metric, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(url) DO NOTHING`,
    )
    .run(f.url, f.source, f.title, f.description, f.image, f.metric, now.toISOString());
}

export function removeFavorite(url: string): void {
  db().prepare(`DELETE FROM radar_favorites WHERE url = ?`).run(url);
}

/** Ajoute un relevé d'étoiles (un par 6 heures au plus, 120 au plus). Pure, testée. */
export function withStarPoint(points: readonly StarPoint[], stars: number, now: Date = new Date()): StarPoint[] {
  const last = points.at(-1);
  if (last && now.getTime() - new Date(last.at).getTime() < 6 * 3600_000) return [...points.slice(0, -1), { at: last.at, stars }];
  return [...points, { at: now.toISOString(), stars }].slice(-120);
}

export function saveStars(url: string, points: readonly StarPoint[]): void {
  db().prepare(`UPDATE radar_favorites SET stars_json = ? WHERE url = ?`).run(JSON.stringify(points), url);
}

/**
 * Progression des étoiles : depuis l'ajout, et sur environ 7 jours si l'historique
 * le permet. Pure, testée.
 */
export function starGrowth(points: readonly StarPoint[], now: Date = new Date()): { sinceAdded: number | null; week: number | null } {
  const last = points.at(-1);
  if (!last || points.length < 2) return { sinceAdded: null, week: null };
  const weekAgo = now.getTime() - 7 * 86_400_000;
  const ref = [...points].reverse().find((p) => new Date(p.at).getTime() <= weekAgo);
  return { sinceAdded: last.stars - points[0]!.stars, week: ref ? last.stars - ref.stars : null };
}
