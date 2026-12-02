// Données factices pour scripts/verifier-pages.sh. Écrit « idRecherche idBalayage cléSujet ».
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(process.argv[2]);
const fx = (n) => fs.readFileSync(new URL(`./${n}`, import.meta.url), "utf8");
const now = new Date().toISOString();
const run = "11111111-1111-4111-8111-111111111111";
const disc = "22222222-2222-4222-8222-222222222222";
const snap = "33333333-3333-4333-8333-333333333333";
const key = "abc1234567";
const press = JSON.stringify([{ title: "Article de test", url: "https://www.lemonde.fr/x", source: "Le Monde", sourceUrl: "https://www.lemonde.fr", published: now, summary: null }]);

db.prepare(`INSERT INTO runs (id, kind, topic, options, status, created_at, started_at, finished_at, report_json, brief_md, synth_provider, log, press_json)
            VALUES (?, 'research', 'Godot 4', '{"depth":"quick","days":7}', 'done', ?, ?, ?, ?, ?, 'none', '', ?)`)
  .run(run, now, now, now, fx("research.json"), "# Godot 4\n\n**En bref** — Test.\n\n## Points clés\n- un point\n\n## Pour aller plus loin\n- Godot 4.6\n- GDScript\n- Godot vs Unity", press);
db.prepare(`INSERT INTO runs (id, kind, topic, options, status, created_at, started_at, finished_at, report_json, log)
            VALUES (?, 'discover', '', '{"shallow":true,"zone":"france","theme":"tout"}', 'done', ?, ?, ?, ?, '')`)
  .run(disc, now, now, now, fx("discovery.json"));
db.prepare(`INSERT INTO brief_questions (id, run_id, question, answer, created_at) VALUES ('q1', ?, 'Une question ?', 'Une **réponse**.', ?)`).run(run, now);
db.prepare(`INSERT INTO trend_snapshots (id, zone, status, created_at, finished_at, method, signals, summary) VALUES (?, 'france', 'done', ?, ?, 'claude', '[{"signal":"presse","ok":true,"count":3}]', ?)`)
  .run(snap, now, now, "**En bref** — Résumé de test.\n\n## Ce qui monte\n- un sujet");
const evidence = JSON.stringify([{ signal: "presse", title: "Sujet de test", url: "https://www.lemonde.fr/x", detail: "3 rédactions", magnitude: 3, links: [{ title: "Article", url: "https://www.lemonde.fr/x", source: "Le Monde" }] }, { signal: "gnews", title: "Autre", url: "https://news.google.com/x", detail: "2 articles liés", magnitude: 2, sourceName: "Le HuffPost", sourceUrl: "https://www.huffingtonpost.fr" }]);
db.prepare(`INSERT INTO trend_topics (snapshot_id, key, rank, name, summary, theme, score, evidence) VALUES (?, ?, 1, 'Sujet de test', 'Un résumé.', 'politique', 80, ?)`).run(snap, key, evidence);
db.prepare(`INSERT INTO topic_sheets (key, zone, markdown, created_at) VALUES (?, 'france', '## En bref\nFiche de test.', ?)`).run(key, now);
db.prepare(`INSERT INTO watches (id, topic, frequency, hour, weekday, depth, enabled, created_at, next_run_at) VALUES ('w1', 'Godot', 'weekly', 8, 1, 'quick', 1, ?, ?)`).run(now, now);
db.prepare(`INSERT INTO prefs (key, value) VALUES ('surligner', '["Godot"]')`).run();
db.close();
process.stdout.write(`${run} ${disc} ${key}\n`);
