import path from "node:path";
import { z } from "zod";
import { readUserSettings } from "@/lib/user-settings";

export const SynthProvider = z.enum(["claude-code", "ollama", "none"]);
export type SynthProviderName = z.infer<typeof SynthProvider>;

const EnvSchema = z.object({
  NEWSA_PYTHON: z.string().min(1).default("python3"),
  NEWSA_ENGINE_DIR: z.string().min(1).default("./engine"),
  NEWSA_DATA_DIR: z.string().min(1).default("./data"),
  NEWSA_SYNTH_PROVIDER: SynthProvider.default("claude-code"),
  NEWSA_CLAUDE_BIN: z.string().min(1).default("claude"),
  NEWSA_CLAUDE_MODEL: z.string().optional(),
  NEWSA_OLLAMA_URL: z.string().url().default("http://127.0.0.1:11434"),
  NEWSA_OLLAMA_MODEL: z.string().optional(),
  NEWSA_BRIEF_LANGUAGE: z.string().min(1).default("français"),
  NEWSA_NOTIFY: z
    .enum(["0", "1", "true", "false"])
    .default("1")
    .transform((v) => v === "1" || v === "true"),
  NEWSA_MOCK: z
    .enum(["0", "1", "true", "false"])
    .default("0")
    .transform((v) => v === "1" || v === "true"),
});

export interface AppConfig {
  readonly python: string;
  readonly engineDir: string;
  readonly engineScript: string;
  readonly dataDir: string;
  readonly dbPath: string;
  readonly synthProvider: SynthProviderName;
  readonly claudeBin: string;
  readonly claudeModel: string | undefined;
  /** Serveur Ollama et modèle, quand l'IA qui rédige est locale. */
  readonly ollamaUrl: string;
  readonly ollamaModel: string | undefined;
  readonly briefLanguage: string;
  readonly mock: boolean;
  /** Notifications de bureau à la fin de chaque recherche. */
  readonly notify: boolean;
}

function emptyToUndefined(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(env).map(([k, v]) => [k, v === undefined || v.trim() === "" ? undefined : v.trim()]),
  );
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): AppConfig {
  const parsed = EnvSchema.parse(emptyToUndefined(env));
  const engineDir = path.resolve(cwd, parsed.NEWSA_ENGINE_DIR);
  const dataDir = path.resolve(cwd, parsed.NEWSA_DATA_DIR);
  return {
    python: parsed.NEWSA_PYTHON,
    engineDir,
    engineScript: path.join(engineDir, "skills", "last30days", "scripts", "last30days.py"),
    dataDir,
    dbPath: path.join(dataDir, "newsa.db"),
    synthProvider: parsed.NEWSA_SYNTH_PROVIDER,
    claudeBin: parsed.NEWSA_CLAUDE_BIN,
    claudeModel: parsed.NEWSA_CLAUDE_MODEL,
    ollamaUrl: parsed.NEWSA_OLLAMA_URL.replace(/\/+$/, ""),
    ollamaModel: parsed.NEWSA_OLLAMA_MODEL,
    briefLanguage: parsed.NEWSA_BRIEF_LANGUAGE,
    mock: parsed.NEWSA_MOCK,
    notify: parsed.NEWSA_NOTIFY,
  };
}

let cached: AppConfig | undefined;
/** La langue et l'IA choisies dans Réglages l'emportent sur .env.local, sans redémarrage. */
export function config(): AppConfig {
  cached ??= loadConfig();
  const s = readUserSettings(cached.dataDir);
  if (!s.langue && !s.ia && !s.ollamaModele) return cached;
  return {
    ...cached,
    ...(s.langue ? { briefLanguage: s.langue } : {}),
    ...(s.ia ? { synthProvider: s.ia } : {}),
    ...(s.ollamaModele ? { ollamaModel: s.ollamaModele } : {}),
  };
}

/** Nom lisible de l'IA qui rédige, pour les messages. */
export function aiName(cfg: AppConfig = config()): string {
  return cfg.synthProvider === "ollama" ? `Ollama${cfg.ollamaModel ? ` (${cfg.ollamaModel})` : ""}` : cfg.synthProvider === "claude-code" ? "Claude Code" : "aucune IA";
}
