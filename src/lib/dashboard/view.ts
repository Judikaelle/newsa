import { watchesRepo } from "../repo";
import { dashboardStore, runningZone } from "./scheduler";
import { matchesWatch } from "./watches";
import { momentumOf, type Momentum, type Snapshot, type StoredTopic } from "./store";

export interface TopicView extends StoredTopic {
  readonly momentum: Momentum;
  /** Scores des relevés récents, du plus ancien au plus récent (0 = absent). */
  readonly spark: number[];
  readonly firstSeen: string | null;
  /** Veille active qui correspond à ce sujet. */
  readonly watchedAs: string | null;
}

export interface DashboardView {
  readonly zone: string;
  readonly snapshot: Snapshot | null;
  readonly lastAttempt: Snapshot | null;
  readonly running: boolean;
  readonly topics: TopicView[];
}

const SPARK_POINTS = 12;

export function dashboardView(zone: string, theme: string | null): DashboardView {
  const store = dashboardStore();
  const recent = store.recentDone(zone, SPARK_POINTS); // du plus récent au plus ancien
  const current = recent[0] ?? null;
  const lastAttempt = store.lastAny(zone) ?? null;
  if (!current) return { zone, snapshot: null, lastAttempt, running: runningZone() === zone, topics: [] };

  const chronological = [...recent].reverse();
  const scores = store.scores(chronological.map((s) => s.id));
  const topics = store.topicsOf(current.id).filter((t) => !theme || theme === "tout" || t.theme === theme);
  const firstSeen = store.firstSeen(topics.map((t) => t.key));
  const watches = watchesRepo().list().filter((w) => w.enabled);

  return {
    zone,
    snapshot: current,
    lastAttempt,
    running: runningZone() === zone,
    topics: topics.map((t) => {
      const byShot = scores.get(t.key) ?? new Map<string, number>();
      const history = chronological.slice(0, -1).map((s) => byShot.get(s.id) ?? null);
      return {
        ...t,
        momentum: momentumOf(history, t.score),
        spark: chronological.map((s) => byShot.get(s.id) ?? 0),
        firstSeen: firstSeen.get(t.key) ?? null,
        watchedAs: watches.find((w) => matchesWatch(w.topic, t))?.topic ?? null,
      };
    }),
  };
}
