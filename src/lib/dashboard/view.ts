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
  /** Apparu depuis le dernier relevé que l'utilisateur a vu dans cette zone. */
  readonly newForYou: boolean;
}

export interface DashboardView {
  readonly zone: string;
  readonly snapshot: Snapshot | null;
  readonly lastAttempt: Snapshot | null;
  readonly running: boolean;
  readonly topics: TopicView[];
  /** Sujets nouveaux pour l'utilisateur (0 au premier passage). */
  readonly newForYouCount: number;
}

const SPARK_POINTS = 12;

/** Cookie du dernier relevé vu, par zone. */
export const seenCookie = (zone: string) => `newsa-vu-${zone}`;

export function dashboardView(zone: string, theme: string | null, seenSnapshotId: string | null = null): DashboardView {
  const store = dashboardStore();
  const recent = store.recentDone(zone, SPARK_POINTS); // du plus récent au plus ancien
  const current = recent[0] ?? null;
  const lastAttempt = store.lastAny(zone) ?? null;
  if (!current) return { zone, snapshot: null, lastAttempt, running: runningZone() === zone, topics: [], newForYouCount: 0 };

  const chronological = [...recent].reverse();
  const scores = store.scores(chronological.map((s) => s.id));
  const topics = store.topicsOf(current.id).filter((t) => !theme || theme === "tout" || t.theme === theme);
  const firstSeen = store.firstSeen(topics.map((t) => t.key));
  const watches = watchesRepo().list().filter((w) => w.enabled);
  // Premier passage (aucun relevé vu) : rien n'est « nouveau pour toi », sinon tout le serait.
  const seen = seenSnapshotId && seenSnapshotId !== current.id ? store.get(seenSnapshotId) : undefined;
  const seenKeys = seen ? new Set(store.topicsOf(seen.id).map((t) => t.key)) : null;

  const views = topics.map((t) => {
    const byShot = scores.get(t.key) ?? new Map<string, number>();
    const history = chronological.slice(0, -1).map((s) => byShot.get(s.id) ?? null);
    return {
      ...t,
      momentum: momentumOf(history, t.score),
      spark: chronological.map((s) => byShot.get(s.id) ?? 0),
      firstSeen: firstSeen.get(t.key) ?? null,
      watchedAs: watches.find((w) => matchesWatch(w.topic, t))?.topic ?? null,
      newForYou: seenKeys ? !seenKeys.has(t.key) : false,
    };
  });
  return {
    newForYouCount: views.filter((v) => v.newForYou).length,
    topics: views,
    zone,
    snapshot: current,
    lastAttempt,
    running: runningZone() === zone,
  };
}
