import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { RunCancelledError } from "../cancel";
import { aiName, config } from "../config";
import { runProcess } from "../proc";
import { recordUsage } from "../usage";
import { saveRateLimits } from "../claude-limits";
import { buildSynthesisPrompt, SYSTEM_PROMPT } from "./prompt";
import type { Synthesizer } from "./index";

const TIMEOUT_MS = 6 * 60_000;

const ClaudeJsonResult = z.object({
  type: z.string().optional(),
  subtype: z.string().optional(),
  is_error: z.boolean().default(false),
  result: z.string().default(""),
});

export class SynthesisError extends Error {
  override readonly name = "SynthesisError";
}

/** Arguments de `claude -p` : aucun outil, aucune session persistée. Pure, testée. */
export function claudeArgs(model: string | undefined, systemPrompt: string = SYSTEM_PROMPT): string[] {
  const args = [
    "-p",
    // Flux détaillé : le résultat, plus les limites d'usage de l'abonnement (session 5 h, semaine).
    "--output-format",
    "stream-json",
    "--verbose",
    "--tools",
    "",
    "--no-session-persistence",
    // Isolation : aucun serveur MCP, seuls les réglages utilisateur (pas ceux d'un projet ni d'un dossier partagé).
    "--strict-mcp-config",
    "--setting-sources",
    "user",
    "--system-prompt",
    systemPrompt,
  ];
  if (model) args.push("--model", model);
  return args;
}

/** Les objets JSON d'une sortie : une ligne par événement (flux) ou un seul objet. */
function jsonEvents(stdout: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const line of stdout.split("\n")) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      out.push(JSON.parse(t) as Record<string, unknown>);
    } catch {
      /* ligne partielle */
    }
  }
  if (!out.length) {
    try {
      out.push(JSON.parse(stdout.trim()) as Record<string, unknown>);
    } catch {
      /* rien de lisible */
    }
  }
  return out;
}

/** L'événement « result » du flux (ou l'objet unique de l'ancien format). */
function resultEvent(stdout: string): Record<string, unknown> | undefined {
  const events = jsonEvents(stdout);
  return [...events].reverse().find((e) => e.type === "result") ?? (events.length === 1 ? events[0] : undefined);
}

export interface RateWindow {
  /** Part utilisée, de 0 à 1. */
  readonly utilization: number;
  /** Réinitialisation (ISO). */
  readonly resetsAt: string | null;
}

export interface RateLimits {
  readonly fiveHour: RateWindow | null;
  readonly sevenDay: RateWindow | null;
}

/** Limites d'usage de l'abonnement annoncées dans le flux (événement rate_limit_event). Pure, testée. */
export function parseRateLimits(stdout: string): RateLimits | null {
  const ev = [...jsonEvents(stdout)].reverse().find((e) => e.type === "rate_limit_event");
  const windows = (ev?.rate_limit_info as { unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }> } | undefined)?.unifiedWindows;
  if (!windows) return null;
  const win = (w?: { utilization?: number; resetsAt?: number }): RateWindow | null =>
    w && typeof w.utilization === "number" ? { utilization: w.utilization, resetsAt: typeof w.resetsAt === "number" ? new Date(w.resetsAt * 1000).toISOString() : null } : null;
  return { fiveHour: win(windows.five_hour), sevenDay: win(windows.seven_day) };
}

export function parseClaudeOutput(stdout: string): string {
  const data = resultEvent(stdout);
  if (!data) throw new SynthesisError("Réponse de Claude Code illisible (JSON attendu).");
  const parsed = ClaudeJsonResult.safeParse(data);
  if (!parsed.success) throw new SynthesisError("Réponse de Claude Code inattendue.");
  if (parsed.data.is_error || !parsed.data.result.trim()) {
    throw new SynthesisError(`Claude Code a renvoyé une erreur : ${parsed.data.result || parsed.data.subtype || "inconnue"}`);
  }
  return parsed.data.result.trim();
}

export interface AskClaudeInput {
  readonly system: string;
  readonly prompt: string;
  /** Usage, pour la consommation affichée dans Réglages (« brief », « fiche »…). */
  readonly purpose?: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

/**
 * Appel non interactif de Claude Code (`claude -p`) avec l'abonnement de l'utilisateur.
 * Le prompt passe par stdin ; aucun outil n'est autorisé, et on s'exécute dans le
 * dossier temporaire pour ne charger aucun CLAUDE.md de projet.
 */
/** Volume et durée annoncés par Claude Code dans sa réponse JSON (si présents). Pure, testée. */
export function claudeMeta(stdout: string): { inputTokens?: number; outputTokens?: number; durationMs?: number } {
  try {
    const d = (resultEvent(stdout) ?? {}) as {
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      duration_ms?: number;
    };
    const u = d.usage ?? {};
    const input = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    return {
      ...(d.usage ? { inputTokens: input, outputTokens: u.output_tokens ?? 0 } : {}),
      ...(typeof d.duration_ms === "number" ? { durationMs: d.duration_ms } : {}),
    };
  } catch {
    return {};
  }
}

/** Appel à l'IA qui rédige : Claude Code, ou Ollama quand l'IA choisie est locale. */
export async function askClaude(input: AskClaudeInput): Promise<string> {
  if (config().synthProvider === "ollama") return askOllama(input);
  const started = Date.now();
  let stdout = "";
  let ok = false;
  try {
    const out = await askClaudeOnce(input, (s) => (stdout = s));
    ok = true;
    return out;
  } finally {
    const limits = parseRateLimits(stdout);
    if (limits) saveRateLimits(limits);
    recordUsage({
      service: "claude",
      purpose: input.purpose ?? "autre",
      units: 1,
      ok,
      detail: { durationMs: Date.now() - started, ...claudeMeta(stdout) },
    });
  }
}

/** Dossier de travail privé (0700) : jamais /tmp, où un CLAUDE.md ou des hooks pourraient être déposés. */
function privateCwd(): string {
  const dir = path.join(config().dataDir, "claude-cwd");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  return dir;
}

async function askClaudeOnce({ system, prompt, signal, timeoutMs = TIMEOUT_MS }: AskClaudeInput, keepStdout: (s: string) => void): Promise<string> {
  const cfg = config();
  let res;
  try {
    res = await runProcess(cfg.claudeBin, claudeArgs(cfg.claudeModel, system), {
      cwd: privateCwd(),
      stdin: prompt,
      timeoutMs,
      signal,
    });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    throw new SynthesisError(
      code === "ENOENT"
        ? `Claude Code introuvable (« ${cfg.claudeBin} »). Installe-le ou règle NEWSA_CLAUDE_BIN.`
        : `Impossible de lancer Claude Code : ${(e as Error).message}`,
    );
  }
  keepStdout(res.stdout);
  if (res.aborted) throw new RunCancelledError();
  if (res.timedOut) throw new SynthesisError("Claude Code a dépassé le délai.");
  if (res.code !== 0) {
    // En mode json, les erreurs (ex. non connecté) arrivent souvent sur stdout.
    try {
      return parseClaudeOutput(res.stdout);
    } catch (e) {
      const detail = (res.stderr || res.stdout).trim().split("\n").slice(-4).join("\n");
      throw new SynthesisError(`${(e as Error).message}\n${detail}`.trim());
    }
  }
  return parseClaudeOutput(res.stdout);
}

/**
 * Fenêtre de contexte demandée à Ollama : son réglage par défaut (quelques milliers de jetons)
 * tronquerait sans prévenir les 40 preuves d'un brief.
 */
const OLLAMA_CONTEXT = 32_768;

/** Corps de la requête /api/chat d'Ollama, sans flux. Pure, testée. */
export function ollamaRequest(model: string, system: string, prompt: string): Record<string, unknown> {
  return {
    model,
    stream: false,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
    options: { num_ctx: OLLAMA_CONTEXT },
  };
}

/** IA locale : le serveur Ollama de la machine (gratuit, rien ne quitte l'ordinateur). */
async function askOllama({ system, prompt, signal, timeoutMs = TIMEOUT_MS }: AskClaudeInput): Promise<string> {
  const cfg = config();
  if (!cfg.ollamaModel) throw new SynthesisError("Aucun modèle Ollama choisi : règle-le dans Réglages › IA qui rédige.");
  const timeout = AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ollamaRequest(cfg.ollamaModel, system, prompt)),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    if (signal?.aborted) throw new RunCancelledError();
    if (timeout.aborted) throw new SynthesisError("Ollama a dépassé le délai.");
    throw new SynthesisError(`Ollama ne répond pas (${cfg.ollamaUrl}) : lance « ollama serve ». ${(e as Error).message}`);
  }
  const data = (await res.json().catch(() => ({}))) as { message?: { content?: string }; error?: string };
  if (!res.ok || data.error) throw new SynthesisError(`Ollama a renvoyé une erreur : ${data.error ?? res.status}`);
  // Les modèles qui « réfléchissent » (qwen, deepseek…) peuvent glisser leur raisonnement entre <think>.
  const text = (data.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) throw new SynthesisError("Ollama a renvoyé une réponse vide.");
  return text;
}

/** Extrait le premier objet JSON d'une réponse (l'IA peut l'entourer de ```json). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new SynthesisError("L'IA n'a pas renvoyé de JSON.");
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    throw new SynthesisError("JSON de l'IA illisible.");
  }
}

/** Brief rédigé par l'IA choisie (Claude Code ou Ollama) ; `name` est enregistré avec le brief. */
export const aiSynthesizer = (name: "claude-code" | "ollama"): Synthesizer => ({
  name,
  async synthesize({ topic, parsed, previousBrief, onLog, signal, press }) {
    const cfg = config();
    const prompt = buildSynthesisPrompt({ topic, parsed, language: cfg.briefLanguage, previousBrief, press });
    onLog?.(`[Newsa] Synthèse avec ${aiName(cfg)} (${Math.round(prompt.length / 1000)} k caractères de preuves)…`);
    return askClaude({ system: SYSTEM_PROMPT, prompt, signal, purpose: "brief" });
  },
});

/** Modèles installés dans Ollama (hors modèles d'embedding, qui ne savent pas écrire), ou null s'il ne répond pas. */
export async function ollamaModels(url = config().ollamaUrl): Promise<string[] | null> {
  try {
    const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(2000) });
    const data = (await res.json()) as { models?: { name: string }[] };
    return (data.models ?? []).map((m) => m.name).filter((n) => !/embed|bge-|minilm/i.test(n)).sort();
  } catch {
    return null;
  }
}
