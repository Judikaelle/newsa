import { randomUUID } from "node:crypto";
import type { DB } from "../db";
import { nextRunAfter } from "../jobs/schedule";
import type { Depth, Frequency, Watch } from "../types";


interface WatchRow {
  id: string;
  topic: string;
  frequency: Frequency;
  hour: number;
  weekday: number;
  depth: Depth;
  enabled: number;
  created_at: string;
  last_run_at: string | null;
  next_run_at: string;
}

function toWatch(r: WatchRow): Watch {
  return {
    id: r.id,
    topic: r.topic,
    frequency: r.frequency,
    hour: r.hour,
    weekday: r.weekday,
    depth: r.depth,
    enabled: r.enabled === 1,
    createdAt: r.created_at,
    lastRunAt: r.last_run_at,
    nextRunAt: r.next_run_at,
  };
}

export interface NewWatch {
  readonly topic: string;
  readonly frequency: Frequency;
  readonly hour: number;
  readonly weekday: number;
  readonly depth: Depth;
}

export function createWatchesRepo(db: DB) {
  return {
    create(input: NewWatch, now: Date = new Date()): Watch {
      const id = randomUUID();
      const next = nextRunAfter(now, input);
      db.prepare(
        `INSERT INTO watches (id, topic, frequency, hour, weekday, depth, enabled, created_at, next_run_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(id, input.topic, input.frequency, input.hour, input.weekday, input.depth, now.toISOString(), next.toISOString());
      const w = this.get(id);
      if (!w) throw new Error("Insertion de la veille échouée");
      return w;
    },

    get(id: string): Watch | undefined {
      const row = db.prepare(`SELECT * FROM watches WHERE id = ?`).get(id) as unknown as WatchRow | undefined;
      return row ? toWatch(row) : undefined;
    },

    list(): Watch[] {
      return (db.prepare(`SELECT * FROM watches ORDER BY created_at ASC`).all() as unknown as WatchRow[]).map(toWatch);
    },

    due(now: Date = new Date()): Watch[] {
      return (
        db.prepare(`SELECT * FROM watches WHERE enabled = 1 AND next_run_at <= ?`).all(now.toISOString()) as unknown as WatchRow[]
      ).map(toWatch);
    },

    markTriggered(id: string, now: Date = new Date()): void {
      const w = this.get(id);
      if (!w) return;
      const next = nextRunAfter(now, w);
      db.prepare(`UPDATE watches SET last_run_at = ?, next_run_at = ? WHERE id = ?`).run(
        now.toISOString(),
        next.toISOString(),
        id,
      );
    },

    setEnabled(id: string, enabled: boolean, now: Date = new Date()): void {
      const w = this.get(id);
      if (!w) return;
      // En réactivant, on repart de maintenant pour ne pas rattraper les échéances manquées.
      const next = enabled ? nextRunAfter(now, w).toISOString() : w.nextRunAt;
      db.prepare(`UPDATE watches SET enabled = ?, next_run_at = ? WHERE id = ?`).run(enabled ? 1 : 0, next, id);
    },

    /** Modifie sujet et planification ; la prochaine échéance est recalculée depuis maintenant. */
    update(id: string, input: NewWatch, now: Date = new Date()): Watch | undefined {
      const next = nextRunAfter(now, input);
      db.prepare(`UPDATE watches SET topic = ?, frequency = ?, hour = ?, weekday = ?, depth = ?, next_run_at = ? WHERE id = ?`).run(
        input.topic,
        input.frequency,
        input.hour,
        input.weekday,
        input.depth,
        next.toISOString(),
        id,
      );
      return this.get(id);
    },

    delete(id: string): void {
      db.prepare(`DELETE FROM watches WHERE id = ?`).run(id);
    },
  };
}

export type WatchesRepo = ReturnType<typeof createWatchesRepo>;
