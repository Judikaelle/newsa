import { randomUUID } from "node:crypto";
import type { DB } from "../db";

/** Sujets ou mots masqués (avec durée), mots surlignés et fiches de sujet. */

export interface Mute {
  readonly id: string;
  readonly kind: "sujet" | "mot";
  /** Clé du sujet, ou mot à masquer. */
  readonly value: string;
  /** Ce qu'on affiche à l'utilisateur. */
  readonly label: string;
  /** Fin du masquage (ISO), ou null pour toujours. */
  readonly until: string | null;
  readonly createdAt: string;
}

interface MuteRow {
  id: string;
  kind: "sujet" | "mot";
  value: string;
  label: string;
  until: string | null;
  created_at: string;
}

const toMute = (r: MuteRow): Mute => ({ id: r.id, kind: r.kind, value: r.value, label: r.label, until: r.until, createdAt: r.created_at });

export function createReadingPrefsRepo(db: DB) {
  return {
    /** Masquages encore actifs. */
    activeMutes(now: Date = new Date()): Mute[] {
      return (
        db.prepare(`SELECT * FROM mutes WHERE until IS NULL OR until > ? ORDER BY created_at DESC`).all(now.toISOString()) as unknown as MuteRow[]
      ).map(toMute);
    },
    mute(kind: Mute["kind"], value: string, label: string, days: number | null, now: Date = new Date()): void {
      const until = days === null ? null : new Date(now.getTime() + days * 86400_000).toISOString();
      db.prepare(`INSERT INTO mutes (id, kind, value, label, until, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(randomUUID(), kind, value, label, until, now.toISOString());
    },
    unmute(id: string): void {
      db.prepare(`DELETE FROM mutes WHERE id = ?`).run(id);
    },
    /** Efface les masquages expirés. */
    purgeExpired(now: Date = new Date()): number {
      return db.prepare(`DELETE FROM mutes WHERE until IS NOT NULL AND until <= ?`).run(now.toISOString()).changes as number;
    },

    highlights(): string[] {
      const row = db.prepare(`SELECT value FROM prefs WHERE key = 'surligner'`).get() as { value: string } | undefined;
      return row ? (JSON.parse(row.value) as string[]) : [];
    },
    setHighlights(terms: readonly string[]): void {
      const seen = new Set<string>();
      const clean = terms
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t.length <= 60 && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
        .slice(0, 40);
      db.prepare(`INSERT INTO prefs (key, value) VALUES ('surligner', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(clean));
    },

    sheet(key: string): { markdown: string; createdAt: string } | undefined {
      const r = db.prepare(`SELECT markdown, created_at FROM topic_sheets WHERE key = ?`).get(key) as { markdown: string; created_at: string } | undefined;
      return r ? { markdown: r.markdown, createdAt: r.created_at } : undefined;
    },
    saveSheet(key: string, zone: string, markdown: string): void {
      db.prepare(
        `INSERT INTO topic_sheets (key, zone, markdown, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET markdown = excluded.markdown, created_at = excluded.created_at, zone = excluded.zone`,
      ).run(key, zone, markdown, new Date().toISOString());
    },
  };
}

export type ReadingPrefsRepo = ReturnType<typeof createReadingPrefsRepo>;
