import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";

/**
 * SQLite intégré à Node (node:sqlite, Node ≥ 22.13) : aucune compilation native,
 * ce qui compte sur une distribution immuable comme Bazzite.
 */
export type DB = DatabaseSync;

const MIGRATIONS: readonly string[] = [
  `CREATE TABLE watches (
     id          TEXT PRIMARY KEY,
     topic       TEXT NOT NULL,
     frequency   TEXT NOT NULL CHECK (frequency IN ('daily','weekly')),
     hour        INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
     weekday     INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
     depth       TEXT NOT NULL CHECK (depth IN ('quick','default','deep')),
     enabled     INTEGER NOT NULL DEFAULT 1,
     created_at  TEXT NOT NULL,
     last_run_at TEXT,
     next_run_at TEXT NOT NULL
   );
   CREATE TABLE runs (
     id            TEXT PRIMARY KEY,
     kind          TEXT NOT NULL CHECK (kind IN ('research','discover')),
     topic         TEXT NOT NULL,
     options       TEXT NOT NULL,
     watch_id      TEXT REFERENCES watches(id) ON DELETE SET NULL,
     status        TEXT NOT NULL CHECK (status IN ('queued','collecting','synthesizing','done','failed')),
     created_at    TEXT NOT NULL,
     started_at    TEXT,
     finished_at   TEXT,
     report_json   TEXT,
     brief_md      TEXT,
     synth_provider TEXT,
     error         TEXT,
     log           TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX runs_created ON runs(created_at DESC);
   CREATE INDEX runs_status ON runs(status);
   CREATE INDEX runs_watch ON runs(watch_id, created_at DESC);`,
  // 2 — tableau de bord des tendances : relevés périodiques et sujets suivis dans le temps.
  `CREATE TABLE trend_snapshots (
     id          TEXT PRIMARY KEY,
     zone        TEXT NOT NULL,
     status      TEXT NOT NULL CHECK (status IN ('running','done','failed')),
     created_at  TEXT NOT NULL,
     finished_at TEXT,
     method      TEXT,
     signals     TEXT NOT NULL DEFAULT '[]',
     error       TEXT,
     log         TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX trend_snapshots_zone ON trend_snapshots(zone, created_at DESC);
   CREATE TABLE trend_topics (
     snapshot_id TEXT NOT NULL REFERENCES trend_snapshots(id) ON DELETE CASCADE,
     key         TEXT NOT NULL,
     rank        INTEGER NOT NULL,
     name        TEXT NOT NULL,
     summary     TEXT NOT NULL,
     theme       TEXT,
     score       REAL NOT NULL,
     evidence    TEXT NOT NULL,
     PRIMARY KEY (snapshot_id, key)
   );
   CREATE INDEX trend_topics_key ON trend_topics(key);`,
  // 3 — questions posées sur un brief.
  `CREATE TABLE brief_questions (
     id         TEXT PRIMARY KEY,
     run_id     TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
     question   TEXT NOT NULL,
     answer     TEXT,
     error      TEXT,
     created_at TEXT NOT NULL
   );
   CREATE INDEX brief_questions_run ON brief_questions(run_id, created_at);`,
  // 4 — brief rédigé d'un relevé de tendances (bouton « Résumer »).
  `ALTER TABLE trend_snapshots ADD COLUMN summary TEXT;`,
  // 5 — fiches de sujet, sujets ou mots masqués, préférences de lecture.
  `CREATE TABLE topic_sheets (
     key        TEXT PRIMARY KEY,
     zone       TEXT NOT NULL,
     markdown   TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE TABLE mutes (
     id         TEXT PRIMARY KEY,
     kind       TEXT NOT NULL CHECK (kind IN ('sujet','mot')),
     value      TEXT NOT NULL,
     label      TEXT NOT NULL,
     until      TEXT,
     created_at TEXT NOT NULL
   );
   CREATE TABLE prefs (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
  // 6 — presse trouvée pour une recherche (Google News + flux), à côté des réseaux.
  `ALTER TABLE runs ADD COLUMN press_json TEXT;`,
  // 7 — consommation : appels à Claude, crédits ScrapeCreators.
  `CREATE TABLE usage_events (
     id      INTEGER PRIMARY KEY AUTOINCREMENT,
     at      TEXT NOT NULL,
     service TEXT NOT NULL,
     purpose TEXT NOT NULL,
     units   REAL NOT NULL,
     ok      INTEGER NOT NULL,
     detail  TEXT
   );
   CREATE INDEX usage_events_at ON usage_events(at);`,
  // 8 — Radar : favoris « À regarder » (avec l'historique des étoiles pour GitHub).
  `CREATE TABLE radar_favorites (
     url         TEXT PRIMARY KEY,
     source      TEXT NOT NULL,
     title       TEXT NOT NULL,
     description TEXT,
     image       TEXT,
     metric      TEXT,
     added_at    TEXT NOT NULL,
     stars_json  TEXT NOT NULL DEFAULT '[]'
   );`,
];

/** Exécute `fn` dans une transaction (BEGIN IMMEDIATE … COMMIT / ROLLBACK). */
export function transaction<T>(db: DB, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function migrate(db: DB): void {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number } | undefined;
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    const sql = MIGRATIONS[v];
    if (sql === undefined) break;
    transaction(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

export function openDatabase(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

const globalForDb = globalThis as unknown as { __newsaDb?: DB };

/** Connexion partagée (survit au rechargement à chaud de Next en dev). */
export function db(): DB {
  globalForDb.__newsaDb ??= openDatabase(config().dbPath);
  return globalForDb.__newsaDb;
}
