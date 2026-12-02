import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { RunCancelledError } from "../cancel";
import { config } from "../config";
import { runProcess, stripAnsi } from "../proc";
import type { DiscoverOptions, ResearchOptions } from "../types";

/** Délais maximums par profil : le moteur interroge des dizaines de sources. */
const TIMEOUTS_MS = {
  quick: 8 * 60_000,
  default: 15 * 60_000,
  deep: 30 * 60_000,
  discover: 15 * 60_000,
  discoverShallow: 5 * 60_000,
  diagnose: 60_000,
} as const;

export class EngineError extends Error {
  override readonly name = "EngineError";
}

/**
 * Arguments d'une recherche. Pure, testée.
 * Le sujet vient toujours après `--` pour qu'il ne soit jamais lu comme une option,
 * et les cookies du navigateur ne sont jamais lus.
 */
export function researchArgs(topic: string, opts: ResearchOptions, mock: boolean): string[] {
  const args = ["--emit=json", "--auto-resolve", "--no-browser-cookies", "--days", String(opts.days)];
  if (opts.depth === "quick") args.push("--quick");
  if (opts.depth === "deep") args.push("--deep");
  if (mock) args.push("--mock");
  args.push("--", topic);
  return args;
}

/** Communautés balayées pour une tendance : subreddits choisis et Hacker News. */
export interface CommunityScope {
  readonly subreddits: readonly string[];
  readonly hackernews: boolean;
}

const SUBREDDIT_RE = /^[A-Za-z0-9_]{2,21}$/;

/** `--subreddits` et `--search` pour un périmètre ; null s'il n'y a rien à balayer. Pure, testée. */
export function scopeArgs(scope: CommunityScope): string[] | null {
  const subs = scope.subreddits.map((s) => s.replace(/^r\//, "").trim()).filter((s) => SUBREDDIT_RE.test(s));
  const sources = [...(subs.length ? ["reddit"] : []), ...(scope.hackernews ? ["hackernews"] : [])];
  if (!sources.length) return null;
  return [...(subs.length ? [`--subreddits=${subs.join(",")}`] : []), `--search=${sources.join(",")}`];
}

function discoverFlag(domain: string): string {
  const d = domain.trim();
  // Forme `--discover=…` : le domaine reste attaché à l'option même s'il commence par « - ».
  return d ? `--discover=${d}` : "--discover";
}

/** Arguments d'un balayage de tendances en un coup ; domaine vide = tendances globales. Pure, testée. */
export function discoverArgs(domain: string, opts: DiscoverOptions, mock: boolean, scope?: CommunityScope): string[] {
  const args = ["--emit=json", "--no-browser-cookies", discoverFlag(domain)];
  if (opts.shallow) args.push("--discover-shallow");
  if (scope) args.push(...(scopeArgs(scope) ?? []));
  if (mock) args.push("--mock");
  return args;
}

/** Étape 1 du protocole jugé : balayage et candidats (fichier de nominations dans saveDir). Pure, testée. */
export function nominateArgs(domain: string, opts: DiscoverOptions, mock: boolean, scope: CommunityScope, saveDir: string): string[] {
  const args = [discoverFlag(domain), "--nominate-only", "--no-browser-cookies", `--save-dir=${saveDir}`];
  if (opts.shallow) args.push("--discover-shallow");
  args.push(...(scopeArgs(scope) ?? []));
  if (mock) args.push("--mock");
  return args;
}

type Log = (line: string) => void;

function engineEnv(): NodeJS.ProcessEnv {
  return { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8", NO_COLOR: "1" };
}

/** Lance le moteur et renvoie son stdout (JSON brut, non validé). */
async function runEngine(args: string[], timeoutMs: number, log?: Log, signal?: AbortSignal): Promise<string> {
  const cfg = config();
  if (!fs.existsSync(cfg.engineScript)) {
    throw new EngineError(`Moteur last30days introuvable (${cfg.engineScript}). Lance « npm run setup ».`);
  }
  let res;
  try {
    res = await runProcess(cfg.python, [cfg.engineScript, ...args], {
      cwd: cfg.engineDir,
      env: engineEnv(),
      timeoutMs,
      signal,
      onStderrLine: log ? (line) => log(stripAnsi(line).trimEnd()) : undefined,
    });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    throw new EngineError(
      code === "ENOENT"
        ? `Python introuvable (« ${cfg.python} »). Règle NEWSA_PYTHON dans .env.local.`
        : `Impossible de lancer le moteur : ${(e as Error).message}`,
    );
  }
  if (res.aborted) throw new RunCancelledError();
  if (res.timedOut) throw new EngineError(`Le moteur a dépassé le délai (${Math.round(timeoutMs / 60_000)} min).`);
  if (res.code !== 0) {
    const detail = stripAnsi(res.stderr || res.stdout).trim().split("\n").slice(-6).join("\n");
    throw new EngineError(`Le moteur s'est arrêté avec le code ${res.code ?? res.signal}.${detail ? `\n${detail}` : ""}`);
  }
  const out = res.stdout.trim();
  if (!out) throw new EngineError("Le moteur n'a rien renvoyé.");
  return out;
}

export async function runResearch(topic: string, opts: ResearchOptions, log: Log, signal?: AbortSignal): Promise<string> {
  const cfg = config();
  log(`[Newsa] Collecte sur ${opts.days} jours (profil ${opts.depth})${cfg.mock ? ", mode démo" : ""}…`);
  return runEngine(researchArgs(topic, opts, cfg.mock), TIMEOUTS_MS[opts.depth], log, signal);
}

export async function runDiscover(domain: string, opts: DiscoverOptions, log: Log, signal?: AbortSignal): Promise<string> {
  const cfg = config();
  log(`[Newsa] Balayage des tendances${domain.trim() ? ` : ${domain.trim()}` : " globales"}${opts.shallow ? " (rapide)" : ""}${cfg.mock ? ", mode démo" : ""}…`);
  return runEngine(
    discoverArgs(domain, opts, cfg.mock),
    opts.shallow ? TIMEOUTS_MS.discoverShallow : TIMEOUTS_MS.discover,
    log,
    signal,
  );
}

export interface Credential {
  readonly key: string;
  readonly label: string;
  readonly present: boolean;
}

export interface Diagnosis {
  readonly ok: boolean;
  readonly error?: string;
  readonly availableSources: string[];
  readonly credentials: Credential[];
  readonly externalCommands: Record<string, boolean>;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Ce que le moteur peut interroger sur cette machine (`--diagnose`). Ne lève jamais. */
export async function diagnose(): Promise<Diagnosis> {
  const empty = { availableSources: [], credentials: [], externalCommands: {} };
  let raw: string;
  try {
    raw = await runEngine(["--diagnose", "--no-browser-cookies"], TIMEOUTS_MS.diagnose);
  } catch (e) {
    return { ok: false, error: (e as Error).message, ...empty };
  }
  let data: Record<string, unknown>;
  try {
    data = asRecord(JSON.parse(raw));
  } catch {
    return { ok: false, error: "Diagnostic du moteur illisible (JSON attendu).", ...empty };
  }
  const sources = Array.isArray(data.available_sources) ? data.available_sources.filter((s): s is string => typeof s === "string") : [];
  const credentials = Object.entries(asRecord(asRecord(data.permission_preflight).credentials))
    .map(([key, v]) => {
      const c = asRecord(v);
      return { key, label: typeof c.label === "string" ? c.label : key, present: c.present === true };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
  const externalCommands = Object.fromEntries(
    Object.entries(asRecord(data.external_commands)).map(([k, v]) => [k, v === true]),
  );
  return { ok: true, availableSources: sources, credentials, externalCommands };
}

// --- Tendances des communautés, protocole jugé (nominate → judge → finalize) ------

export type Judge = (bundle: unknown) => Promise<ReadonlyArray<{ id: string; name: string; junk: boolean; worthiness: number }> | null>;

/** Rapport de découverte vide (« rien de solide ») au format du contrat 1.x. */
function nothingSolid(bundle: Record<string, unknown>): string {
  const status = (bundle.source_status ?? {}) as Record<string, { state?: string }>;
  return JSON.stringify({
    schema_version: "1.1",
    kind: "discovery",
    domain: typeof bundle.domain === "string" ? bundle.domain : "",
    generated_at: new Date().toISOString(),
    window_days: 30,
    source_status: Object.fromEntries(Object.entries(status).map(([k, v]) => [k, v?.state ?? "error"])),
    feeds: null,
    results: [],
    warnings: [],
    outcome: "nothing-solid",
    weak_signal: null,
  });
}

/**
 * Tendances des communautés avec tri par Claude, via le protocole en trois temps du
 * moteur. En cas d'échec du protocole, repli sur le balayage en un coup (règle de
 * dégradation du moteur). Renvoie le JSON du contrat de découverte.
 */
export async function runDiscoverJudged(
  domain: string,
  opts: DiscoverOptions,
  scope: CommunityScope,
  judge: Judge,
  log: Log,
  signal?: AbortSignal,
): Promise<string> {
  const cfg = config();
  const timeout = opts.shallow ? TIMEOUTS_MS.discoverShallow : TIMEOUTS_MS.discover;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newsa-tendances-"));
  const common = ["--no-browser-cookies", `--save-dir=${dir}`, ...(cfg.mock ? ["--mock"] : [])];
  try {
    log(`[Communautés] Balayage ${scopeArgs(scope)?.join(" ") ?? ""}${cfg.mock ? " (mode démo)" : ""}…`);
    await runEngine(nominateArgs(domain, opts, cfg.mock, scope, dir), timeout, log, signal);
    const bundleFile = path.join(dir, "discover-nominations.json");
    if (!fs.existsSync(bundleFile)) throw new EngineError("pas de fichier de nominations");
    const bundle = JSON.parse(fs.readFileSync(bundleFile, "utf8")) as Record<string, unknown>;
    if (!Array.isArray(bundle.nominations) || bundle.nominations.length === 0) return nothingSolid(bundle);

    const judgments = (await judge(bundle)) ?? [];
    const judgmentsFile = path.join(dir, "judgments.json");
    fs.writeFileSync(judgmentsFile, JSON.stringify({ bundle_id: bundle.bundle_id, judgments }));
    await runEngine(["--discover", `--judgments=${judgmentsFile}`, ...common], timeout, log, signal);
    // Aucun sujet retenu (tout jugé hors sujet ou sous le seuil) : pas de rapport en attente.
    if (!fs.existsSync(path.join(dir, "discover-pending.json"))) return nothingSolid(bundle);

    return await runEngine(["--discover", "--finalize", "--emit=json", ...common], TIMEOUTS_MS.diagnose, log, signal);
  } catch (e) {
    if (e instanceof RunCancelledError || signal?.aborted) throw e;
    log(`[Communautés] Protocole de tri indisponible (${(e as Error).message.split("\n")[0]}), balayage simple.`);
    return runEngine(discoverArgs(domain, { shallow: true }, cfg.mock, scope), TIMEOUTS_MS.discoverShallow, log, signal);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// --- État détaillé des sources (`doctor --cached --json`) ---------------------------

export type SourceAudit = "working" | "unverified" | "not-working" | "could-be-on" | "opt-in" | "other";

export interface SourceDoctor {
  readonly name: string;
  readonly audit: SourceAudit;
  readonly detail: string;
  readonly fix: string;
}

/** Résume la sortie JSON de `doctor` : un état par source et la correction suggérée. Pure, testée. */
export function summarizeDoctor(data: unknown): SourceDoctor[] {
  const sources = asRecord(asRecord(data).sources);
  const known: readonly string[] = ["working", "unverified", "not-working", "could-be-on", "opt-in"];
  return Object.entries(sources)
    .map(([name, raw]) => {
      const s = asRecord(raw);
      const audit = typeof s.audit_state === "string" && known.includes(s.audit_state) ? (s.audit_state as SourceAudit) : "other";
      const backends = Array.isArray(s.backends) ? s.backends.map(asRecord) : [];
      const fix = typeof s.fix === "string" && s.fix ? s.fix : (backends.find((b) => typeof b.fix === "string" && b.fix)?.fix as string | undefined) ?? "";
      const detail = typeof s.detail === "string" ? s.detail : "";
      return { name, audit, detail, fix };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** État des sources selon le moteur (cache de quelques minutes). Ne lève jamais. */
export async function doctor(): Promise<{ ok: true; sources: SourceDoctor[] } | { ok: false; error: string }> {
  try {
    const raw = await runEngine(["doctor", "--cached", "--json"], 2 * 60_000);
    return { ok: true, sources: summarizeDoctor(JSON.parse(raw)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
