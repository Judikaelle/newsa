import { isSpecializedOnly } from "../signals";
import { readingPrefsRepo, watchesRepo } from "../repo";
import type { Mute } from "../repo/reading-prefs";
import { dashboardStore, runningZone } from "./scheduler";
import { matchesWatch } from "./watches";
import { propagationOf, sameStory, type Propagation } from "./propagation";
import { loadTrendsConfig } from "../trends/config";

function otherZones(zone: string): string[] {
  try {
    return Object.keys(loadTrendsConfig().tableau.zones).filter((z) => z !== zone);
  } catch {
    return [];
  }
}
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
  /** Chemin et élargissement du sujet au fil des relevés. */
  readonly propagation: Propagation;
  /** Autres zones où la même histoire est dans les tendances (identifiants). */
  readonly alsoIn: string[];
}

export interface DashboardView {
  readonly zone: string;
  readonly snapshot: Snapshot | null;
  readonly lastAttempt: Snapshot | null;
  readonly running: boolean;
  readonly topics: TopicView[];
  /** Sujets nouveaux pour l'utilisateur (0 au premier passage). */
  readonly newForYouCount: number;
  /** Sujets du relevé masqués par l'utilisateur (sujet ou mot). */
  readonly hiddenCount: number;
}

const SPARK_POINTS = 12;

/** Un sujet est-il masqué ? Par sa clé, ou parce qu'un mot masqué y figure. Pure, testée. */
export function isMuted(t: Pick<StoredTopic, "key" | "name" | "summary" | "evidence">, mutes: readonly Mute[]): boolean {
  return mutes.some((m) => (m.kind === "sujet" ? m.value === t.key : matchesWatch(m.value, { name: t.name, summary: t.summary, evidence: [] })));
}

/** Cookie du dernier relevé vu, par zone. */
export const seenCookie = (zone: string) => `newsa-vu-${zone}`;

export function dashboardView(zone: string, theme: string | null, seenSnapshotId: string | null = null): DashboardView {
  const store = dashboardStore();
  const recent = store.recentDone(zone, SPARK_POINTS); // du plus récent au plus ancien
  const current = recent[0] ?? null;
  const lastAttempt = store.lastAny(zone) ?? null;
  if (!current) return { zone, snapshot: null, lastAttempt, running: runningZone() === zone, topics: [], newForYouCount: 0, hiddenCount: 0 };

  const chronological = [...recent].reverse();
  const scores = store.scores(chronological.map((s) => s.id));
  const mutes = readingPrefsRepo().activeMutes();
  // « Tout » : l'actualité ; un sujet né seulement de GitHub, Steam… ne se voit que sous son thème.
  const themed = store
    .topicsOf(current.id)
    .filter((t) => (!theme || theme === "tout" ? !isSpecializedOnly(t.evidence.map((e) => e.signal)) : t.theme === theme));
  const topics = themed.filter((t) => !isMuted(t, mutes));
  const firstSeen = store.firstSeen(topics.map((t) => t.key));
  const watches = watchesRepo().list().filter((w) => w.enabled);
  // Premier passage (aucun relevé vu) : rien n'est « nouveau pour toi », sinon tout le serait.
  const seen = seenSnapshotId && seenSnapshotId !== current.id ? store.get(seenSnapshotId) : undefined;
  const seenKeys = seen ? new Set(store.topicsOf(seen.id).map((t) => t.key)) : null;

  const signals = store.signalsBySnapshot(chronological.map((s) => s.id));
  // Les autres zones du tableau, à leur dernier relevé : la même histoire y est-elle ?
  const others = otherZones(zone).map((z) => ({ zone: z, topics: (() => {
    const last = store.recentDone(z, 1)[0];
    return last ? store.topicsOf(last.id) : [];
  })() }));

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
      propagation: propagationOf(
        chronological
          .map((s) => ({ at: s.createdAt, signals: signals.get(t.key)?.get(s.id) ?? [] }))
          .filter((a) => a.signals.length),
      ),
      alsoIn: others.filter((o) => o.topics.some((x) => sameStory(t, x))).map((o) => o.zone),
    };
  });
  return {
    hiddenCount: themed.length - topics.length,
    newForYouCount: views.filter((v) => v.newForYou).length,
    topics: views,
    zone,
    snapshot: current,
    lastAttempt,
    running: runningZone() === zone,
  };
}
