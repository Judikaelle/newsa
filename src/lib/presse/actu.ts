import { config } from "../config";
import { loadTrendsConfig, selectionFor } from "../trends/config";
import { pressWindowHours } from "../trends/run";
import { significantWords } from "./regroupement";
import { collectPress, mockPress, type PressArticle } from "./releve";
import { parseNewsSearch, type PressHit } from "./search";

/**
 * L'onglet Actu : ce qui s'est passé, par zone et par thème. Tes flux plus la rubrique
 * Google News correspondante ; regroupement par mots communs, sans IA ni crédit.
 */

/** Rubriques Google News par thème (null : pas de rubrique, flux seuls). */
const GN_TOPIC: Readonly<Record<string, string | null>> = {
  tout: null,
  politique: "NATION",
  economie: "BUSINESS",
  tech: "TECHNOLOGY",
  science: "SCIENCE",
  sante: "HEALTH",
  climat: "SCIENCE",
  culture: "ENTERTAINMENT",
  musique: "ENTERTAINMENT",
  sport: "SPORTS",
  jeux: null,
  regions: null,
};

const GN_EDITION: Readonly<Record<string, string>> = {
  france: "hl=fr&gl=FR&ceid=FR:fr",
  monde: "hl=en-US&gl=US&ceid=US:en",
  europe: "hl=fr&gl=FR&ceid=FR:fr",
  francophonie: "hl=fr&gl=FR&ceid=FR:fr",
};

/** URL de la rubrique Google News d'une zone et d'un thème. Pure, testée. */
export function googleNewsSection(zone: string, theme: string): string | null {
  const edition = GN_EDITION[zone];
  if (!edition) return null;
  // Hors France, la politique se lit à l'échelle du monde.
  const topic = theme === "politique" && zone !== "france" ? "WORLD" : (GN_TOPIC[theme] ?? null);
  if (theme === "tout") return `https://news.google.com/rss?${edition}`;
  return topic ? `https://news.google.com/rss/headlines/section/topic/${topic}?${edition}` : null;
}

export interface ActuStory {
  readonly title: string;
  /** L'article qui porte l'histoire (titre, chapô, image). */
  readonly lead: PressHit;
  readonly outlets: string[];
  readonly latest: string | null;
  readonly articles: PressHit[];
}

export interface Actu {
  readonly zone: string;
  readonly theme: string;
  readonly hours: number;
  readonly fetchedAt: string;
  readonly stories: ActuStory[];
  readonly latest: PressHit[];
  readonly feedErrors: string[];
}

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: Actu }>();

/** Similarité de deux titres : mots significatifs communs rapportés au plus court. */
function similarity(a: Set<string>, b: Set<string>): { shared: number; ratio: number } {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return { shared, ratio: shared / Math.max(1, Math.min(a.size, b.size)) };
}

/**
 * Histoires (≥ 2 rédactions) et fil chronologique. Regroupement strict : un article
 * rejoint une histoire s'il ressemble à son article de référence (pas d'enchaînement
 * de proche en proche). Le titre retenu est le plus représentatif du groupe. Pure, testée.
 */
export function buildActu(articles: readonly PressHit[]): { stories: ActuStory[]; latest: PressHit[] } {
  const sorted = [...articles].sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  const words = sorted.map((a) => significantWords(a.title));
  const groups: number[][] = [];
  sorted.forEach((_, i) => {
    const target = groups.find((g) => {
      const s = similarity(words[g[0]!]!, words[i]!);
      return s.shared >= 2 && s.ratio >= 0.5;
    });
    if (target) target.push(i);
    else groups.push([i]);
  });
  const stories = groups
    .map((g) => {
      const members = g.map((i) => sorted[i]!);
      // Titre représentatif : l'article le plus proche des autres.
      const central = g.reduce(
        (best, i) => {
          const score = g.reduce((sum, j) => (i === j ? sum : sum + similarity(words[i]!, words[j]!).shared), 0);
          return score > best.score ? { i, score } : best;
        },
        { i: g[0]!, score: -1 },
      ).i;
      const lead = sorted[central]!;
      const outlets = [...new Set(members.map((a) => a.source))];
      return {
        title: lead.title,
        lead,
        outlets,
        latest: members[0]?.published ?? null,
        articles: [lead, ...members.filter((a) => a !== lead)],
      };
    })
    .filter((s) => s.outlets.length >= 2)
    .sort((a, b) => b.outlets.length - a.outlets.length || (b.latest ?? "").localeCompare(a.latest ?? ""))
    .slice(0, 9);
  return { stories, latest: sorted.slice(0, 80) };
}

export async function loadActu(zone: string, theme: string, force = false): Promise<Actu> {
  const key = `${zone}/${theme}`;
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const hours = pressWindowHours(theme);
  const sel = selectionFor(loadTrendsConfig(), zone, theme);
  const since = Date.now() - hours * 3600_000;
  const errors: string[] = [];
  const section = googleNewsSection(zone, theme);
  const [own, gn] = await Promise.all([
    config().mock ? Promise.resolve(mockPress(sel.feeds)) : collectPress(sel.feeds, hours),
    section && !config().mock
      ? fetch(section, { headers: { "user-agent": "Mozilla/5.0 Newsa/0.1" }, signal: AbortSignal.timeout(15_000) })
          .then(async (r) => (r.ok ? parseNewsSearch(await r.text()) : (errors.push(`Google News HTTP ${r.status}`), [])))
          .catch((e: unknown) => (errors.push(`Google News : ${e instanceof Error ? e.message : e}`), [] as PressHit[]))
      : Promise.resolve([] as PressHit[]),
  ]);
  for (const f of own.feeds) if (!f.ok) errors.push(`${f.nom} (${f.error ?? "erreur"})`);
  const articles: PressHit[] = [
    ...own.articles.map((a: PressArticle) => ({ ...a, sourceUrl: null })),
    ...gn.filter((a) => !a.published || new Date(a.published).getTime() >= since),
  ];
  const value: Actu = { zone, theme, hours, fetchedAt: new Date().toISOString(), ...buildActu(articles), feedErrors: errors };
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Bloc horaire d'un article pour le fil : « Dans l'heure », « Ce matin », « Hier »… Pure, testée. */
export function timeBucket(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "Sans date";
  const d = new Date(iso);
  if (now.getTime() - d.getTime() < 3600_000) return "Dans l'heure";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(d)) / 86400_000);
  if (diffDays === 0) return d.getHours() < 12 ? "Ce matin" : d.getHours() < 18 ? "Cet après-midi" : "Ce soir";
  if (diffDays === 1) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(d).replace(/^./, (c) => c.toUpperCase());
}
