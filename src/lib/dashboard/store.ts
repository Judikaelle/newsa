import { randomUUID } from "node:crypto";
import { transaction, type DB } from "../db";
import { SIGNAL_LABELS, type SignalId } from "../signals";
import type { DashboardTopic, Evidence, PreviousTopic } from "./fusion";

export type SnapshotStatus = "running" | "done" | "failed";

export interface SignalStatus {
  readonly signal: SignalId;
  readonly ok: boolean;
  readonly count: number;
  readonly error?: string;
}

export interface Snapshot {
  readonly id: string;
  readonly zone: string;
  readonly status: SnapshotStatus;
  readonly createdAt: string;
  readonly finishedAt: string | null;
  readonly method: string | null;
  readonly signals: SignalStatus[];
  readonly error: string | null;
  readonly log: string;
  readonly summary: string | null;
}

export interface StoredTopic extends DashboardTopic {
  readonly snapshotId: string;
  readonly rank: number;
}

interface SnapshotRow {
  id: string;
  zone: string;
  status: SnapshotStatus;
  created_at: string;
  finished_at: string | null;
  method: string | null;
  signals: string;
  error: string | null;
  log: string;
  summary: string | null;
}

interface TopicRow {
  snapshot_id: string;
  key: string;
  rank: number;
  name: string;
  summary: string;
  theme: string | null;
  score: number;
  evidence: string;
}

/** Un signal retiré (Lobsters, décembre 2026) subsiste dans les anciens relevés : ignoré à la lecture. */
export const knownSignal = (s: string): s is SignalId => Object.hasOwn(SIGNAL_LABELS, s);

const toSnapshot = (r: SnapshotRow): Snapshot => ({
  id: r.id,
  zone: r.zone,
  status: r.status,
  createdAt: r.created_at,
  finishedAt: r.finished_at,
  method: r.method,
  signals: (JSON.parse(r.signals) as SignalStatus[]).filter((s) => knownSignal(s.signal)),
  error: r.error,
  log: r.log,
  summary: r.summary ?? null,
});

const toTopic = (r: TopicRow): StoredTopic => ({
  snapshotId: r.snapshot_id,
  key: r.key,
  rank: r.rank,
  name: r.name,
  summary: r.summary,
  theme: r.theme,
  score: r.score,
  evidence: (JSON.parse(r.evidence) as Evidence[]).filter((e) => knownSignal(e.signal)),
});

const LOG_MAX = 20_000;

export function createDashboardStore(db: DB) {
  return {
    create(zone: string, now: Date = new Date()): Snapshot {
      const id = randomUUID();
      db.prepare(`INSERT INTO trend_snapshots (id, zone, status, created_at) VALUES (?, ?, 'running', ?)`).run(id, zone, now.toISOString());
      return this.get(id)!;
    },

    get(id: string): Snapshot | undefined {
      const r = db.prepare(`SELECT * FROM trend_snapshots WHERE id = ?`).get(id) as unknown as SnapshotRow | undefined;
      return r ? toSnapshot(r) : undefined;
    },

    appendLog(id: string, line: string): void {
      db.prepare(`UPDATE trend_snapshots SET log = substr(log || ? || char(10), -${LOG_MAX}) WHERE id = ?`).run(line, id);
    },

    finish(id: string, topics: readonly DashboardTopic[], signals: readonly SignalStatus[], method: string, now: Date = new Date()): void {
      transaction(db, () => {
        const ins = db.prepare(
          `INSERT INTO trend_topics (snapshot_id, key, rank, name, summary, theme, score, evidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        topics.forEach((t, i) => ins.run(id, t.key, i + 1, t.name, t.summary, t.theme, t.score, JSON.stringify(t.evidence)));
        db.prepare(`UPDATE trend_snapshots SET status = 'done', finished_at = ?, signals = ?, method = ? WHERE id = ?`).run(
          now.toISOString(),
          JSON.stringify(signals),
          method,
          id,
        );
      });
    },

    setSummary(id: string, summary: string): void {
      db.prepare(`UPDATE trend_snapshots SET summary = ? WHERE id = ?`).run(summary, id);
    },

    fail(id: string, error: string, now: Date = new Date()): void {
      db.prepare(`UPDATE trend_snapshots SET status = 'failed', finished_at = ?, error = ? WHERE id = ?`).run(now.toISOString(), error, id);
    },

    /** Au démarrage : un relevé « en cours » a été interrompu par l'arrêt du serveur. */
    failInterrupted(): number {
      return db
        .prepare(`UPDATE trend_snapshots SET status = 'failed', error = 'Interrompu par l''arrêt de Newsa.', finished_at = ? WHERE status = 'running'`)
        .run(new Date().toISOString()).changes as number;
    },

    /** Dernier relevé de la zone, quel que soit son statut. */
    lastAny(zone: string): Snapshot | undefined {
      const r = db.prepare(`SELECT * FROM trend_snapshots WHERE zone = ? ORDER BY created_at DESC LIMIT 1`).get(zone) as unknown as SnapshotRow | undefined;
      return r ? toSnapshot(r) : undefined;
    },

    /** Relevés réussis, du plus récent au plus ancien. */
    recentDone(zone: string, limit = 16): Snapshot[] {
      return (
        db.prepare(`SELECT * FROM trend_snapshots WHERE zone = ? AND status = 'done' ORDER BY created_at DESC LIMIT ?`).all(zone, limit) as unknown as SnapshotRow[]
      ).map(toSnapshot);
    },

    topicsOf(snapshotId: string): StoredTopic[] {
      return (db.prepare(`SELECT * FROM trend_topics WHERE snapshot_id = ? ORDER BY rank`).all(snapshotId) as unknown as TopicRow[]).flatMap((r) => {
        const t = toTopic(r);
        // Sujet qui ne reposait que sur un signal retiré : plus rien à montrer.
        return t.evidence.length || r.evidence === "[]" ? [t] : [];
      });
    },

    /** Scores par clé et par relevé, pour les courbes et la dynamique. */
    scores(snapshotIds: readonly string[]): Map<string, Map<string, number>> {
      const out = new Map<string, Map<string, number>>();
      if (!snapshotIds.length) return out;
      const rows = db
        .prepare(`SELECT snapshot_id, key, score FROM trend_topics WHERE snapshot_id IN (${snapshotIds.map(() => "?").join(",")})`)
        .all(...snapshotIds) as unknown as Array<{ snapshot_id: string; key: string; score: number }>;
      for (const r of rows) {
        const m = out.get(r.key) ?? new Map<string, number>();
        m.set(r.snapshot_id, r.score);
        out.set(r.key, m);
      }
      return out;
    },

    /** Signaux présents pour chaque sujet, par relevé (pour la propagation). */
    signalsBySnapshot(snapshotIds: readonly string[]): Map<string, Map<string, SignalId[]>> {
      const out = new Map<string, Map<string, SignalId[]>>();
      if (!snapshotIds.length) return out;
      const rows = db
        .prepare(`SELECT snapshot_id, key, evidence FROM trend_topics WHERE snapshot_id IN (${snapshotIds.map(() => "?").join(",")})`)
        .all(...snapshotIds) as unknown as Array<{ snapshot_id: string; key: string; evidence: string }>;
      for (const r of rows) {
        const m = out.get(r.key) ?? new Map<string, SignalId[]>();
        m.set(r.snapshot_id, [...new Set((JSON.parse(r.evidence) as Evidence[]).map((e) => e.signal).filter(knownSignal))]);
        out.set(r.key, m);
      }
      return out;
    },

    /** Sujets vus récemment (dernier nom connu), pour que la fusion reprenne leurs clés. */
    previousTopics(zone: string, sinceHours = 48, limit = 60, now: Date = new Date()): PreviousTopic[] {
      const since = new Date(now.getTime() - sinceHours * 3600_000).toISOString();
      return db
        .prepare(
          `SELECT t.key AS key, t.name AS name, MAX(s.created_at) AS seen, MAX(t.score) AS best
             FROM trend_topics t JOIN trend_snapshots s ON s.id = t.snapshot_id
            WHERE s.zone = ? AND s.status = 'done' AND s.created_at >= ?
            GROUP BY t.key ORDER BY seen DESC, best DESC LIMIT ?`,
        )
        .all(zone, since, limit) as unknown as PreviousTopic[];
    },

    /** Toutes les apparitions d'un sujet, de la plus ancienne à la plus récente. */
    historyOf(key: string): Array<StoredTopic & { zone: string; createdAt: string }> {
      return (
        db
          .prepare(
            `SELECT t.*, s.zone AS zone, s.created_at AS created_at FROM trend_topics t JOIN trend_snapshots s ON s.id = t.snapshot_id
              WHERE t.key = ? AND s.status = 'done' ORDER BY s.created_at`,
          )
          .all(key) as unknown as Array<TopicRow & { zone: string; created_at: string }>
      ).map((r) => ({ ...toTopic(r), zone: r.zone, createdAt: r.created_at }));
    },

    /** Relevés réussis d'une zone depuis une date, du plus ancien au plus récent. */
    doneSince(zone: string, since: string): Snapshot[] {
      return (
        db.prepare(`SELECT * FROM trend_snapshots WHERE zone = ? AND status = 'done' AND created_at >= ? ORDER BY created_at`).all(zone, since) as unknown as SnapshotRow[]
      ).map(toSnapshot);
    },

    /** Première apparition d'une clé (pour « depuis… »). */
    firstSeen(keys: readonly string[]): Map<string, string> {
      if (!keys.length) return new Map();
      const rows = db
        .prepare(
          `SELECT t.key AS key, MIN(s.created_at) AS first FROM trend_topics t JOIN trend_snapshots s ON s.id = t.snapshot_id
            WHERE t.key IN (${keys.map(() => "?").join(",")}) GROUP BY t.key`,
        )
        .all(...keys) as unknown as Array<{ key: string; first: string }>;
      return new Map(rows.map((r) => [r.key, r.first]));
    },

    /**
     * Mémoire longue : après `compactDays` jours, un relevé ne garde que l'essentiel
     * (noms, scores, signaux et leurs chiffres) ; il est effacé après `deleteDays` jours.
     */
    prune(now: Date = new Date(), compactDays = 14, deleteDays = 90): { compacted: number; deleted: number } {
      const compactBefore = new Date(now.getTime() - compactDays * 86400_000).toISOString();
      const deleteBefore = new Date(now.getTime() - deleteDays * 86400_000).toISOString();
      const deleted = db.prepare(`DELETE FROM trend_snapshots WHERE created_at < ?`).run(deleteBefore).changes as number;
      let compacted = 0;
      transaction(db, () => {
        const rows = db
          .prepare(
            `SELECT t.snapshot_id, t.key, t.evidence FROM trend_topics t JOIN trend_snapshots s ON s.id = t.snapshot_id
              WHERE s.created_at < ? AND (t.evidence LIKE '%"links"%' OR t.evidence LIKE '%"image"%')`,
          )
          .all(compactBefore) as unknown as Array<{ snapshot_id: string; key: string; evidence: string }>;
        const upd = db.prepare(`UPDATE trend_topics SET evidence = ? WHERE snapshot_id = ? AND key = ?`);
        for (const r of rows) {
          const slim = (JSON.parse(r.evidence) as Evidence[]).map((e) => ({ signal: e.signal, title: e.title, url: e.url, detail: e.detail, magnitude: e.magnitude }));
          upd.run(JSON.stringify(slim), r.snapshot_id, r.key);
          compacted++;
        }
        db.prepare(`UPDATE trend_snapshots SET log = '' WHERE created_at < ? AND log != ''`).run(compactBefore);
      });
      return { compacted, deleted };
    },
  };
}

export type DashboardStore = ReturnType<typeof createDashboardStore>;

// --- Dynamique ---------------------------------------------------------------------

export type Momentum = "nouveau" | "retour" | "hausse" | "stable" | "installe" | "baisse";

export const MOMENTUM_LABELS: Readonly<Record<Momentum, string>> = {
  nouveau: "Nouveau",
  retour: "Revient",
  hausse: "En hausse",
  stable: "Stable",
  installe: "Installé",
  baisse: "En baisse",
};

/**
 * Dynamique d'un sujet d'après ses scores dans les relevés précédents
 * (du plus ancien au plus récent, null quand il était absent). Pure, testée.
 */
export function momentumOf(history: ReadonlyArray<number | null>, current: number): Momentum {
  const seen = history.filter((s): s is number => s !== null);
  if (!seen.length) return "nouveau";
  // Absent du relevé précédent mais vu avant : le sujet revient (cycle de vie à la Google Trends).
  if (history[history.length - 1] === null) return "retour";
  const last = [...history].reverse().find((s): s is number => s !== null)!;
  if (current >= last * 1.3) return "hausse";
  if (current <= last * 0.7) return "baisse";
  return seen.length >= 3 ? "installe" : "stable";
}
