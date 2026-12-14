import fs from "node:fs";
import { config } from "./config";
import { runProcess } from "./proc";

/** Ce dont Newsa a besoin sur la machine, vérifié à la demande (page Installation). */

export interface Check {
  readonly name: string;
  readonly ok: boolean;
  /** Obligatoire : sans lui, Newsa ne cherche rien. */
  readonly required: boolean;
  readonly detail: string;
  /** À lancer dans un terminal quand ça manque. */
  readonly fix: string | null;
}

/** Première ligne de `cmd --version`, ou null si le programme ne se lance pas. */
async function version(cmd: string, args = ["--version"]): Promise<string | null> {
  try {
    const r = await runProcess(cmd, args, { timeoutMs: 5000 });
    return r.code === 0 ? (r.stdout || r.stderr).trim().split("\n")[0] || "?" : null;
  } catch {
    return null;
  }
}

/** « Python 3.12.3 » → vrai si 3.12 ou plus. Pure, testée. */
export function pythonOk(v: string | null): boolean {
  const m = v?.match(/(\d+)\.(\d+)/);
  return Boolean(m && (Number(m[1]) > 3 || (Number(m[1]) === 3 && Number(m[2]) >= 12)));
}

export async function installChecks(): Promise<Check[]> {
  const cfg = config();
  const [py, claude, ytdlp] = await Promise.all([version(cfg.python), version(cfg.claudeBin), version("yt-dlp")]);
  const engine = fs.existsSync(cfg.engineScript);
  const node = Number(process.versions.node.split(".")[0]);
  return [
    { name: "Node.js 22 ou plus", ok: node >= 22, required: true, detail: `version ${process.versions.node}`, fix: node >= 22 ? null : "Installe Node.js 22 ou plus : https://nodejs.org" },
    {
      name: "Python 3.12 ou plus",
      ok: pythonOk(py),
      required: true,
      detail: py ? `${py} (${cfg.python})` : `« ${cfg.python} » introuvable`,
      fix: pythonOk(py) ? null : "Installe Python 3.12 ou plus, puis relance : npm run setup",
    },
    {
      name: "Moteur last30days",
      ok: engine,
      required: true,
      detail: engine ? cfg.engineDir : "pas encore installé",
      fix: engine ? null : "npm run setup",
    },
    {
      name: "Claude Code (rédaction des briefs)",
      ok: Boolean(claude) || cfg.synthProvider === "none",
      required: false,
      detail: cfg.synthProvider === "none" ? "désactivé : briefs bruts, sans IA" : (claude ?? "introuvable : les briefs restent bruts"),
      fix: claude || cfg.synthProvider === "none" ? null : "npm i -g @anthropic-ai/claude-code, puis lance « claude » une fois pour te connecter",
    },
    {
      name: "yt-dlp (YouTube et podcasts)",
      ok: Boolean(ytdlp),
      required: false,
      detail: ytdlp ? `version ${ytdlp}` : "introuvable",
      fix: ytdlp ? null : "pipx install yt-dlp (ou le gestionnaire de paquets de ton système)",
    },
  ];
}

/** Vrai si une pièce obligatoire manque : l'accueil propose alors la page Installation. Rapide, sans lancer de programme. */
export function installIncomplete(): boolean {
  return !fs.existsSync(config().engineScript);
}
