import { RunCancelledError } from "../cancel";
import { config } from "../config";
import { runDiscoverJudged, scopeArgs } from "../engine/runner";
import { validateDiscovery } from "../engine/schema";
import { groupArticles } from "../presse/regroupement";
import { collectPress, mockPress } from "../presse/releve";
import type { PressReport } from "../presse/report";
import type { DiscoverOptions } from "../types";
import { DEFAULT_THEME, DEFAULT_ZONE, loadTrendsConfig, selectionFor } from "./config";
import { BundleSchema, judgeNominations } from "./juge";
import { directCommunity } from "./community";
import { settleSignal } from "../signals";
import { hackerNewsFront, redditHot, scrapeCreatorsKey } from "../signals/reddit";
import type { Signal, TrendsReport } from "./report";

/** Fenêtre de la presse : les rubriques lentes (science, culture) publient moins. */
export function pressWindowHours(theme: string): number {
  return ["science", "jeux", "musique"].includes(theme) ? 72 : 48;
}

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Un balayage de tendances : presse et communautés en parallèle.
 * Échoue seulement si les deux signaux échouent. Renvoie le JSON à enregistrer.
 */
export async function runTrends(
  domain: string,
  options: DiscoverOptions,
  log: (line: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const cfg = config();
  const trends = loadTrendsConfig();
  const zone = options.zone ?? DEFAULT_ZONE;
  const theme = options.theme ?? DEFAULT_THEME;
  const sel = selectionFor(trends, zone, theme);
  const useClaude = cfg.synthProvider === "claude-code";
  const themeLabel = theme === DEFAULT_THEME ? null : sel.themeLabel;
  const keyword = normalize(domain.trim());

  const presse = async (): Promise<Signal<PressReport>> => {
    if (!sel.feeds.length) return null;
    const hours = pressWindowHours(theme);
    log(`[Presse] Relevé de ${sel.feeds.length} flux sur ${hours} h…`);
    const collected = cfg.mock ? mockPress(sel.feeds) : await collectPress(sel.feeds, hours, signal);
    const down = collected.feeds.filter((f) => !f.ok);
    if (down.length) log(`[Presse] Flux indisponibles : ${down.map((f) => `${f.nom} (${f.error})`).join(", ")}`);
    const articles = keyword
      ? collected.articles.filter((a) => normalize(`${a.title} ${a.summary ?? ""}`).includes(keyword))
      : collected.articles;
    log(`[Presse] ${articles.length} articles retenus.`);
    const grouped = await groupArticles({ articles, themeLabel, language: cfg.briefLanguage, useClaude, signal, log });
    return {
      ok: true,
      report: {
        kind: "presse",
        generated_at: new Date().toISOString(),
        window_hours: hours,
        method: grouped.method,
        method_note: grouped.note,
        article_count: articles.length,
        feeds: collected.feeds,
        topics: grouped.topics,
      },
    };
  };

  const communaute = async (): Promise<Signal<ReturnType<typeof validateDiscovery>>> => {
    const scope = { subreddits: sel.subreddits, hackernews: sel.hackernews };
    if (!scopeArgs(scope)) return null;
    const subs = sel.subreddits.filter((s) => !["all", "popular"].includes(s.toLowerCase()));
    if (cfg.mock !== true && scrapeCreatorsKey() && (subs.length || sel.hackernews)) {
      // Lecture directe (plus fraîche que l'archive du moteur quand reddit.com bloque l'accès).
      log(`[Communautés] Lecture directe : ${[...subs.map((s) => `r/${s}`), ...(sel.hackernews ? ["Hacker News"] : [])].join(", ")}…`);
      const results = await Promise.all([
        ...(subs.length ? [settleSignal("reddit", () => redditHot(subs, signal))] : []),
        ...(sel.hackernews ? [settleSignal("hackernews", () => hackerNewsFront(signal))] : []),
      ]);
      for (const r of results) log(`[Communautés] ${r.signal} : ${r.ok ? `${r.items.length} publications` : `échec (${r.error})`}`);
      if (results.some((r) => r.ok)) {
        const report = await directCommunity({ results, domain, zoneLabel: sel.zoneLabel, themeLabel, language: cfg.briefLanguage, useClaude, signal, log });
        return { ok: true, report: validateDiscovery(report) };
      }
      log("[Communautés] Lecture directe impossible, repli sur le moteur.");
    }
    const judge = useClaude
      ? async (bundle: unknown) =>
          judgeNominations({
            bundle: BundleSchema.parse(bundle),
            zoneLabel: sel.zoneLabel,
            themeLabel,
            language: cfg.briefLanguage,
            signal,
            log,
          })
      : async () => null;
    const raw = await runDiscoverJudged(domain, { shallow: options.shallow }, scope, judge, log, signal);
    return { ok: true, report: validateDiscovery(JSON.parse(raw)) };
  };

  const [p, c] = await Promise.allSettled([presse(), communaute()]);
  if (signal?.aborted) throw new RunCancelledError();
  for (const r of [p, c]) if (r.status === "rejected" && r.reason instanceof RunCancelledError) throw r.reason;

  const settle = <T>(r: PromiseSettledResult<Signal<T>>, name: string): Signal<T> => {
    if (r.status === "fulfilled") return r.value;
    log(`[${name}] Échec : ${errMsg(r.reason).split("\n")[0]}`);
    return { ok: false, error: errMsg(r.reason) };
  };
  const report: TrendsReport = {
    kind: "tendances",
    version: 1,
    zone,
    theme,
    zone_label: sel.zoneLabel,
    theme_label: sel.themeLabel,
    domain: domain.trim(),
    generated_at: new Date().toISOString(),
    presse: settle(p, "Presse"),
    communaute: settle(c, "Communautés"),
  };
  const okCount = [report.presse, report.communaute].filter((s) => s?.ok).length;
  if (okCount === 0) {
    const errors = [report.presse, report.communaute]
      .map((s, i) => (s && !s.ok ? `${i === 0 ? "Presse" : "Communautés"} : ${s.error}` : null))
      .filter(Boolean);
    throw new Error(errors.length ? errors.join("\n") : "Aucune source configurée pour cette zone et ce thème.");
  }
  return JSON.stringify(report, null, 2);
}
