import { notifyDesktop } from "../notify";
import { significantWords } from "../presse/regroupement";
import type { Watch } from "../types";
import type { DashboardTopic } from "./fusion";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Un sujet de tendance concerne-t-il une veille ? Tous les mots significatifs de la
 * veille (ou, s'il n'y en a pas, son texte entier) doivent apparaître dans le nom du
 * sujet ou dans les titres de ses preuves. Pure, testée.
 */
export function matchesWatch(watchTopic: string, topic: Pick<DashboardTopic, "name" | "summary" | "evidence">): boolean {
  const haystack = norm(
    [topic.name, topic.summary, ...topic.evidence.flatMap((e) => [e.title, ...(e.links ?? []).map((l) => l.title)])].join(" "),
  );
  const words = [...significantWords(watchTopic)];
  if (!words.length) {
    const t = norm(watchTopic).trim();
    return t.length >= 2 && new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(haystack);
  }
  const hayWords = significantWords(haystack);
  return words.every((w) => hayWords.has(w));
}

/** Les veilles actives qui apparaissent dans un relevé, avec le sujet concerné. */
export function watchHits(watches: readonly Watch[], topics: readonly DashboardTopic[]): Array<{ watch: Watch; topic: DashboardTopic }> {
  const hits: Array<{ watch: Watch; topic: DashboardTopic }> = [];
  for (const w of watches.filter((x) => x.enabled)) {
    const topic = topics.find((t) => matchesWatch(w.topic, t));
    if (topic) hits.push({ watch: w, topic });
  }
  return hits;
}

/** Prévient (notification de bureau) quand un sujet suivi est dans les tendances. */
export function notifyWatchHits(zone: string, zoneLabel: string, hits: ReadonlyArray<{ watch: Watch; topic: DashboardTopic }>): void {
  if (!hits.length) return;
  const title = hits.length === 1 ? `Ta veille « ${hits[0]!.watch.topic} » est dans les tendances` : `${hits.length} de tes veilles sont dans les tendances`;
  const body = hits.map((h) => h.topic.name).slice(0, 3).join(" · ") + ` (${zoneLabel})`;
  notifyDesktop({ title, body }, `/tendances?zone=${zone}`);
}
