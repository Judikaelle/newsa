import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { db } from "../db";
import { runProcess } from "../proc";
import { parseResearchJson } from "./schema";

/**
 * Mise à jour du moteur last30days depuis Réglages : vérifier la dernière version
 * publiée, l'installer, la tester en mode démo, et revenir en arrière si le test échoue.
 */

const TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

/** Compare deux étiquettes vX.Y.Z (négatif si a < b). Pure, testée. */
export function compareTags(a: string, b: string): number {
  const pa = TAG.exec(a)?.slice(1).map(Number) ?? [0, 0, 0];
  const pb = TAG.exec(b)?.slice(1).map(Number) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (pa[i]! !== pb[i]!) return pa[i]! - pb[i]!;
  return 0;
}

/** Dernière version stable parmi les sorties de `git ls-remote --tags`. Pure, testée. */
export function latestTag(lsRemote: string): string | null {
  const tags = lsRemote
    .split("\n")
    .map((l) => l.split(/\s+/)[1]?.replace(/^refs\/tags\//, "") ?? "")
    .filter((t) => TAG.test(t));
  return tags.sort(compareTags).at(-1) ?? null;
}

async function git(args: string[], timeoutMs = 60_000) {
  return runProcess("git", ["-C", config().engineDir, ...args], { timeoutMs });
}

export async function installedTag(): Promise<string | null> {
  try {
    const r = await git(["describe", "--tags", "--exact-match"], 10_000);
    return r.code === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

export interface EngineCheck {
  readonly installed: string | null;
  readonly latest: string | null;
  readonly at: string;
  readonly error?: string;
}

const PREF = "moteur:verification";

export function lastEngineCheck(): EngineCheck | null {
  try {
    const row = db().prepare(`SELECT value FROM prefs WHERE key = ?`).get(PREF) as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as EngineCheck) : null;
  } catch {
    return null;
  }
}

function saveCheck(c: EngineCheck): void {
  db().prepare(`INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(PREF, JSON.stringify(c));
}

/** Interroge le dépôt du moteur (un appel réseau, au clic). Ne lève jamais. */
export async function checkEngine(): Promise<EngineCheck> {
  const installed = await installedTag();
  let check: EngineCheck;
  try {
    const r = await git(["ls-remote", "--tags", "--refs", "origin"], 30_000);
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || `git ls-remote (${r.code})`);
    check = { installed, latest: latestTag(r.stdout), at: new Date().toISOString() };
  } catch (e) {
    check = { installed, latest: null, at: new Date().toISOString(), error: e instanceof Error ? e.message : String(e) };
  }
  saveCheck(check);
  return check;
}

/** Le moteur répond-il, et son format de sortie est-il compatible ? (mode démo, sans réseau) */
async function smokeTest(): Promise<string | null> {
  const cfg = config();
  if (!fs.existsSync(cfg.engineScript)) return "script du moteur introuvable";
  const r = await runProcess(cfg.python, [cfg.engineScript, "--mock", "--emit=json", "--no-browser-cookies", "--", "test"], {
    cwd: cfg.engineDir,
    timeoutMs: 120_000,
  });
  if (r.code !== 0) return `le moteur s'arrête (code ${r.code}) : ${r.stderr.trim().split("\n").at(-1) ?? ""}`;
  try {
    parseResearchJson(r.stdout);
    return null;
  } catch (e) {
    return `format de sortie incompatible : ${e instanceof Error ? e.message.split("\n")[0] : e}`;
  }
}

/**
 * Installe `tag`, le teste, et revient à la version précédente si le test échoue.
 * Renvoie un message lisible.
 */
export async function updateEngine(tag: string): Promise<{ ok: boolean; message: string }> {
  if (!TAG.test(tag)) return { ok: false, message: "Version invalide." };
  const previous = await installedTag();
  if (!fs.existsSync(path.join(config().engineDir, ".git"))) return { ok: false, message: "Le moteur n'est pas un dépôt git : relance npm run setup." };
  const fetch = await git(["fetch", "--depth", "1", "origin", `refs/tags/${tag}:refs/tags/${tag}`], 120_000);
  if (fetch.code !== 0) return { ok: false, message: `Téléchargement impossible : ${fetch.stderr.trim().split("\n").at(-1) ?? ""}` };
  const co = await git(["-c", "advice.detachedHead=false", "checkout", "-q", tag]);
  if (co.code !== 0) return { ok: false, message: `Installation impossible : ${co.stderr.trim().split("\n").at(-1) ?? ""}` };
  const problem = await smokeTest();
  if (problem) {
    if (previous) await git(["-c", "advice.detachedHead=false", "checkout", "-q", previous]);
    return { ok: false, message: `${tag} ne passe pas le test (${problem}) : retour à ${previous ?? "la version précédente"}.` };
  }
  await checkEngine();
  return { ok: true, message: `Moteur mis à jour : ${previous ?? "?"} → ${tag}, test réussi.` };
}
