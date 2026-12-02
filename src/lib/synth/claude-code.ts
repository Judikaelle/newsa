import os from "node:os";
import { z } from "zod";
import { RunCancelledError } from "../cancel";
import { config } from "../config";
import { runProcess } from "../proc";
import { recordUsage } from "../usage";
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
    "--output-format",
    "json",
    "--tools",
    "",
    "--no-session-persistence",
    "--system-prompt",
    systemPrompt,
  ];
  if (model) args.push("--model", model);
  return args;
}

export function parseClaudeOutput(stdout: string): string {
  let data: unknown;
  try {
    data = JSON.parse(stdout.trim());
  } catch {
    throw new SynthesisError("Réponse de Claude Code illisible (JSON attendu).");
  }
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
    const d = JSON.parse(stdout.trim()) as {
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

export async function askClaude(input: AskClaudeInput): Promise<string> {
  const started = Date.now();
  let stdout = "";
  let ok = false;
  try {
    const out = await askClaudeOnce(input, (s) => (stdout = s));
    ok = true;
    return out;
  } finally {
    recordUsage({
      service: "claude",
      purpose: input.purpose ?? "autre",
      units: 1,
      ok,
      detail: { durationMs: Date.now() - started, ...claudeMeta(stdout) },
    });
  }
}

async function askClaudeOnce({ system, prompt, signal, timeoutMs = TIMEOUT_MS }: AskClaudeInput, keepStdout: (s: string) => void): Promise<string> {
  const cfg = config();
  let res;
  try {
    res = await runProcess(cfg.claudeBin, claudeArgs(cfg.claudeModel, system), {
      cwd: os.tmpdir(),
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

/** Extrait le premier objet JSON d'une réponse (Claude peut l'entourer de ```json). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new SynthesisError("Claude n'a pas renvoyé de JSON.");
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    throw new SynthesisError("JSON de Claude illisible.");
  }
}

export const claudeCodeSynthesizer: Synthesizer = {
  name: "claude-code",
  async synthesize({ topic, parsed, previousBrief, onLog, signal, press }) {
    const cfg = config();
    const prompt = buildSynthesisPrompt({ topic, parsed, language: cfg.briefLanguage, previousBrief, press });
    onLog?.(`[Newsa] Synthèse avec Claude Code (${Math.round(prompt.length / 1000)} k caractères de preuves)…`);
    return askClaude({ system: SYSTEM_PROMPT, prompt, signal, purpose: "brief" });
  },
};
