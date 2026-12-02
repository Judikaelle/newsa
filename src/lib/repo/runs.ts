import { randomUUID } from "node:crypto";
import { transaction, type DB } from "../db";
import type { DiscoverOptions, ResearchOptions, Run, RunKind, RunStatus } from "../types";


interface RunRow {
  id: string;
  kind: RunKind;
  topic: string;
  options: string;
  watch_id: string | null;
  status: RunStatus;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  report_json: string | null;
  brief_md: string | null;
  synth_provider: string | null;
  error: string | null;
  log: string;
  press_json?: string | null;
}

const LOG_MAX_CHARS = 20_000;

function toRun(r: RunRow): Run {
  return {
    id: r.id,
    kind: r.kind,
    topic: r.topic,
    options: JSON.parse(r.options) as ResearchOptions | DiscoverOptions,
    watchId: r.watch_id,
    status: r.status,
    createdAt: r.created_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    reportJson: r.report_json,
    briefMd: r.brief_md,
    synthProvider: r.synth_provider,
    error: r.error,
    log: r.log,
    pressJson: r.press_json ?? null,
  };
}

const now = () => new Date().toISOString();

export interface NewRun {
  readonly kind: RunKind;
  readonly topic: string;
  readonly options: ResearchOptions | DiscoverOptions;
  readonly watchId?: string | null;
}

/** Colonnes légères pour les listes (sans le JSON du rapport). */
const LIST_COLUMNS =
  "id, kind, topic, options, watch_id, status, created_at, started_at, finished_at, NULL AS report_json, NULL AS brief_md, synth_provider, error, '' AS log, NULL AS press_json";

export function createRunsRepo(db: DB) {
  return {
    create(input: NewRun): Run {
      const id = randomUUID();
      db.prepare(
        `INSERT INTO runs (id, kind, topic, options, watch_id, status, created_at) VALUES (?, ?, ?, ?, ?, 'queued', ?)`,
      ).run(id, input.kind, input.topic, JSON.stringify(input.options), input.watchId ?? null, now());
      const run = this.get(id);
      if (!run) throw new Error("Insertion du run échouée");
      return run;
    },

    get(id: string): Run | undefined {
      const row = db.prepare(`SELECT * FROM runs WHERE id = ?`).get(id) as unknown as RunRow | undefined;
      return row ? toRun(row) : undefined;
    },

    list(opts: { kind?: RunKind; limit?: number; watchId?: string } = {}): Run[] {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.kind) {
        where.push("kind = ?");
        params.push(opts.kind);
      }
      if (opts.watchId) {
        where.push("watch_id = ?");
        params.push(opts.watchId);
      }
      const sql = `SELECT ${LIST_COLUMNS} FROM runs ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT ?`;
      params.push(opts.limit ?? 50);
      return (db.prepare(sql).all(...(params as (string | number)[])) as unknown as RunRow[]).map(toRun);
    },

    /** Recherche dans les sujets et les briefs (insensible à la casse). */
    search(q: string, opts: { kind?: RunKind; limit?: number } = {}): Run[] {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const where = ["(topic LIKE ? ESCAPE '\\' OR brief_md LIKE ? ESCAPE '\\')"];
      const params: (string | number)[] = [like, like];
      if (opts.kind) {
        where.push("kind = ?");
        params.push(opts.kind);
      }
      params.push(opts.limit ?? 200);
      return (
        db.prepare(`SELECT ${LIST_COLUMNS} FROM runs WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`).all(...params) as unknown as RunRow[]
      ).map(toRun);
    },

    /** Prend atomiquement le plus ancien run en attente. */
    claimNext(): Run | undefined {
      return transaction(db, () => {
        const row = db
          .prepare(`SELECT id FROM runs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1`)
          .get() as unknown as { id: string } | undefined;
        if (!row) return undefined;
        db.prepare(`UPDATE runs SET status = 'collecting', started_at = ? WHERE id = ?`).run(now(), row.id);
        return this.get(row.id);
      });
    },

    setStatus(id: string, status: RunStatus): void {
      db.prepare(`UPDATE runs SET status = ? WHERE id = ?`).run(status, id);
    },

    appendLog(id: string, line: string): void {
      db.prepare(
        `UPDATE runs SET log = substr(log || ? || char(10), -${LOG_MAX_CHARS}) WHERE id = ?`,
      ).run(line, id);
    },

    savePress(id: string, pressJson: string): void {
      db.prepare(`UPDATE runs SET press_json = ? WHERE id = ?`).run(pressJson, id);
    },

    saveReport(id: string, reportJson: string): void {
      db.prepare(`UPDATE runs SET report_json = ? WHERE id = ?`).run(reportJson, id);
    },

    complete(id: string, briefMd: string | null, synthProvider: string | null, warning?: string): void {
      db.prepare(
        `UPDATE runs SET status = 'done', brief_md = ?, synth_provider = ?, error = ?, finished_at = ? WHERE id = ?`,
      ).run(briefMd, synthProvider, warning ?? null, now(), id);
    },

    fail(id: string, error: string): void {
      db.prepare(`UPDATE runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?`).run(error, now(), id);
    },

    /** Annule un run qui n'a pas encore démarré. Renvoie false s'il a déjà été pris. */
    cancelQueued(id: string, message: string): boolean {
      return (
        (db
          .prepare(`UPDATE runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status = 'queued'`)
          .run(message, now(), id).changes as number) > 0
      );
    },

    /** Vide le journal technique des runs terminés depuis plus de `days` jours (briefs et preuves gardés). */
    compactOldLogs(days = 30, now: Date = new Date()): number {
      const before = new Date(now.getTime() - days * 86400_000).toISOString();
      return db
        .prepare(`UPDATE runs SET log = '' WHERE status IN ('done','failed') AND finished_at < ? AND log != ''`)
        .run(before).changes as number;
    },

    /** Au démarrage : les runs interrompus par un arrêt du serveur repartent en file. */
    requeueInterrupted(): number {
      return db
        .prepare(`UPDATE runs SET status = 'queued', started_at = NULL WHERE status IN ('collecting','synthesizing')`)
        .run().changes as number;
    },

    hasPendingForWatch(watchId: string): boolean {
      return Boolean(
        db
          .prepare(`SELECT 1 FROM runs WHERE watch_id = ? AND status IN ('queued','collecting','synthesizing') LIMIT 1`)
          .get(watchId),
      );
    },

    /** Dernier brief réussi d'un sujet suivi (pour le « quoi de neuf »). */
    lastBriefForWatch(watchId: string, excludeRunId: string): { date: string; markdown: string } | undefined {
      const row = db
        .prepare(
          `SELECT finished_at, brief_md FROM runs WHERE watch_id = ? AND id != ? AND status = 'done' AND brief_md IS NOT NULL ORDER BY finished_at DESC LIMIT 1`,
        )
        .get(watchId, excludeRunId) as unknown as { finished_at: string; brief_md: string } | undefined;
      return row ? { date: row.finished_at, markdown: row.brief_md } : undefined;
    },

    delete(id: string): void {
      db.prepare(`DELETE FROM runs WHERE id = ? AND status IN ('done','failed','queued')`).run(id);
    },
  };
}

export type RunsRepo = ReturnType<typeof createRunsRepo>;
