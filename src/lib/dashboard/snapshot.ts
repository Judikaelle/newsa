import { config } from "../config";
import { groupArticles } from "../presse/regroupement";
import { collectPress, mockPress } from "../presse/releve";
import { hackerNewsFront, redditHot } from "../signals/reddit";
import { devtoTop, githubTrending, huggingFaceTrending, lobstersHottest, productHunt, steam } from "../signals/tech";
import { bluesky, googleNews, googleTrends, mastodon, settleSignal, wikipedia, type SignalItem, type SignalResult } from "../signals";
import { loadTrendsConfig, selectionFor } from "../trends/config";
import { watchesRepo } from "../repo";
import { fuseSignals, type FusionItem } from "./fusion";
import { notifyWatchHits, watchHits } from "./watches";
import type { DashboardStore, Snapshot } from "./store";

/** Relevé presse de la zone (thème Tout), en sujets repris par plusieurs rédactions. */
async function pressSignal(zone: string, signal: AbortSignal, log: (l: string) => void): Promise<FusionItem[]> {
  const cfg = config();
  const sel = selectionFor(loadTrendsConfig(), zone, "tout");
  if (!sel.feeds.length) return [];
  const collected = cfg.mock ? mockPress(sel.feeds) : await collectPress(sel.feeds, 36, signal);
  log(`[Presse] ${collected.articles.length} articles sur ${sel.feeds.length} flux.`);
  const grouped = await groupArticles({
    articles: collected.articles,
    themeLabel: null,
    language: cfg.briefLanguage,
    useClaude: cfg.synthProvider === "claude-code",
    signal,
    log,
  });
  return grouped.topics.map((t) => ({
    signal: "presse",
    title: t.name,
    url: t.articles[0]?.url ?? null,
    magnitude: (t.independent ?? t.outlets.length) + 0.3 * (t.outlets.length - (t.independent ?? t.outlets.length)),
    detail: copiesText(t.outlets.length, t.independent),
    context: [t.why, ...t.articles.slice(0, 2).map((a) => a.title)].filter(Boolean),
    links: t.articles.slice(0, 12).map((a) => ({ title: a.title, url: a.url, source: a.source, ...(a.video ? { video: true } : {}) })),
    image: t.articles.find((a) => a.image)?.image ?? null,
  }));
}

/** « 5 rédactions, dont 2 reprises de dépêche ». */
export function copiesText(outlets: number, independent: number | undefined): string {
  const copies = outlets - (independent ?? outlets);
  return `${outlets} rédactions${copies > 0 ? `, dont ${copies} reprise${copies > 1 ? "s" : ""} de dépêche` : ""}`;
}

const SNAPSHOT_TIMEOUT_MS = 12 * 60_000;

/**
 * Un relevé complet d'une zone : tous les signaux en parallèle, fusion, enregistrement.
 * Un signal en panne est noté et n'empêche pas le relevé. Ne lève jamais.
 */
export async function runSnapshot(store: DashboardStore, zone: string): Promise<Snapshot> {
  const snap = store.create(zone);
  const log = (line: string) => store.appendLog(snap.id, line);
  const signal = AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS);
  try {
    // Dans le try : une configuration invalide marque le relevé en échec au lieu de lever.
    const cfg = config();
    const trends = loadTrendsConfig();
    const zcfg = trends.tableau.zones[zone];
    const zoneLabel = trends.zones[zone] ?? zone;
    if (!zcfg) throw new Error(`Zone « ${zone} » absente de la section tableau de config/tendances.json.`);
    log(`[Tableau] Relevé ${zoneLabel}${cfg.mock ? " (mode démo : presse factice, autres signaux réels)" : ""}…`);

    const jobs: Array<Promise<SignalResult>> = [
      settleSignal("presse", () => pressSignal(zone, signal, log)),
    ];
    if (zcfg.communautes) {
      const sel = selectionFor(trends, zone, "tout");
      const subs = (zcfg.reddit ?? sel.subreddits).filter((s) => !["all", "popular"].includes(s.toLowerCase()));
      if (subs.length) jobs.push(settleSignal("reddit", () => redditHot(subs, signal)));
      if (sel.hackernews) jobs.push(settleSignal("hackernews", () => hackerNewsFront(signal)));
    }
    if (zcfg.google_trends.length) jobs.push(settleSignal("gtrends", () => googleTrends(zcfg.google_trends, signal)));
    if (zcfg.google_news) jobs.push(settleSignal("gnews", () => googleNews(zcfg.google_news!, signal)));
    if (zcfg.wikipedia) jobs.push(settleSignal("wiki", () => wikipedia(zcfg.wikipedia!, signal)));
    if (zcfg.bluesky) jobs.push(settleSignal("bluesky", () => bluesky(signal)));
    if (zcfg.mastodon) jobs.push(settleSignal("mastodon", () => mastodon(zcfg.mastodon!, signal)));
    const tech = {
      github: githubTrending,
      huggingface: huggingFaceTrending,
      lobsters: lobstersHottest,
      devto: devtoTop,
      producthunt: productHunt,
      steam,
    } as const;
    for (const id of zcfg.tech) jobs.push(settleSignal(id, () => tech[id](signal)));
    const results = await Promise.all(jobs);

    for (const r of results) log(`[${r.signal}] ${r.ok ? `${r.items.length} éléments` : `échec : ${r.error}`}`);
    const items = results.flatMap((r) => r.items as FusionItem[] | SignalItem[]) as FusionItem[];
    if (!results.some((r) => r.ok && r.items.length)) throw new Error("Aucun signal n'a répondu.");

    const { topics, method } = await fuseSignals({
      items,
      previous: store.previousTopics(zone),
      themes: trends.themes,
      zoneLabel,
      language: cfg.briefLanguage,
      useClaude: cfg.synthProvider === "claude-code",
      signal,
      log,
    });
    store.finish(
      snap.id,
      topics,
      results.map((r) => ({ signal: r.signal, ok: r.ok, count: r.items.length, ...(r.error ? { error: r.error } : {}) })),
      method,
    );
    log(`[Tableau] ${topics.length} sujets.`);
    const hits = watchHits(watchesRepo().list(), topics);
    if (hits.length) log(`[Tableau] Veilles présentes : ${hits.map((h) => h.watch.topic).join(", ")}`);
    notifyWatchHits(zone, zoneLabel, hits);
    store.prune();
  } catch (e) {
    const msg = signal.aborted ? "Relevé trop long, abandonné." : e instanceof Error ? e.message : String(e);
    log(`[Tableau] Échec : ${msg}`);
    store.fail(snap.id, msg);
  }
  return store.get(snap.id)!;
}
