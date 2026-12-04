import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProcess } from "./proc";

/**
 * IA locale : le matériel du PC (carte graphique, mémoire) et les modèles Ollama
 * installés, pour dire si un modèle du Radar tournera bien, et s'il vaut la peine
 * d'être comparé à ce que tu as déjà.
 */

export interface Hardware {
  readonly gpu: string | null;
  /** Mémoire de la carte graphique, en Gio. */
  readonly vramGiB: number;
  /** Mémoire vive, en Gio. */
  readonly ramGiB: number;
}

export type ModelKind = "llm" | "embedding" | "autre";

export interface LocalModel {
  readonly name: string;
  readonly params: number | null;
  readonly quant: string | null;
  readonly sizeGiB: number;
  readonly kind: ModelKind;
  readonly moe: boolean;
  readonly installedAt: string;
}

const GiB = 1024 ** 3;

// --- Matériel ---------------------------------------------------------------------------

/** « NVIDIA GeForce RTX 5080, 16303 » → nom et Gio. Pure, testée. */
export function parseNvidiaSmi(out: string): { gpu: string; vramGiB: number } | null {
  const line = out.split("\n").find((l) => l.includes(","));
  if (!line) return null;
  const [name, mib] = line.split(",").map((s) => s.trim());
  const n = Number(mib?.replace(/[^\d.]/g, ""));
  return name && n > 0 ? { gpu: name, vramGiB: Math.round((n / 1024) * 10) / 10 } : null;
}

const g = globalThis as unknown as { __newsaHardware?: { at: number; hw: Hardware } };

/** Carte NVIDIA (nvidia-smi) et mémoire vive. Gardé une heure. Ne lève jamais. */
export async function detectHardware(): Promise<Hardware> {
  if (g.__newsaHardware && Date.now() - g.__newsaHardware.at < 3600_000) return g.__newsaHardware.hw;
  let gpu: { gpu: string; vramGiB: number } | null = null;
  try {
    const r = await runProcess("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { timeoutMs: 10_000 });
    if (r.code === 0) gpu = parseNvidiaSmi(r.stdout);
  } catch {
    /* pas de carte NVIDIA, ou pilote absent */
  }
  const hw: Hardware = { gpu: gpu?.gpu ?? null, vramGiB: gpu?.vramGiB ?? 0, ramGiB: Math.round((os.totalmem() / GiB) * 10) / 10 };
  g.__newsaHardware = { at: Date.now(), hw };
  return hw;
}

// --- Modèles Ollama installés -------------------------------------------------------------

/** « 29.9B » → 29,9 milliards ; « 566.70M » → 566,7 millions. Pure, testée. */
export function parseParamCount(s: string | undefined | null): number | null {
  const m = s?.trim().match(/^([\d.]+)\s*([KMBT])$/i);
  if (!m) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2]!.toUpperCase() as "K" | "M" | "B" | "T"];
  return Number(m[1]) * mult;
}

const EMBEDDING_FAMILIES = /bert|embed|e5|gte|bge/i;

/** Dossier des modèles Ollama : OLLAMA_MODELS (environnement ou environment.d), sinon ~/.ollama/models. */
export function ollamaModelsDir(): string {
  if (process.env.OLLAMA_MODELS) return process.env.OLLAMA_MODELS;
  try {
    const conf = fs.readFileSync(path.join(os.homedir(), ".config", "environment.d", "ollama.conf"), "utf8");
    const v = conf.match(/^OLLAMA_MODELS=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
    if (v) return v;
  } catch {
    /* pas de réglage : emplacement par défaut */
  }
  return path.join(os.homedir(), ".ollama", "models");
}

interface Manifest {
  config?: { digest?: string };
  layers?: Array<{ mediaType?: string; size?: number }>;
}

/** Modèles installés, lus dans les manifestes d'Ollama (sans le lancer). Ne lève jamais. */
export function localModels(dir: string = ollamaModelsDir()): LocalModel[] {
  const root = path.join(dir, "manifests");
  const out: LocalModel[] = [];
  const walk = (d: string): string[] => {
    try {
      return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    } catch {
      return [];
    }
  };
  for (const file of walk(root)) {
    try {
      const rel = path.relative(root, file).split(path.sep); // registry / namespace / model / tag
      const model = rel.at(-2)!;
      const tag = rel.at(-1)!;
      const man = JSON.parse(fs.readFileSync(file, "utf8")) as Manifest;
      const size = (man.layers ?? []).filter((l) => l.mediaType?.endsWith(".model")).reduce((s, l) => s + (l.size ?? 0), 0);
      if (!size) continue;
      let cfg: { model_family?: string; model_type?: string; file_type?: string } = {};
      const digest = man.config?.digest?.replace(":", "-");
      if (digest) cfg = JSON.parse(fs.readFileSync(path.join(dir, "blobs", digest), "utf8"));
      const family = cfg.model_family ?? "";
      out.push({
        name: tag === "latest" ? model : `${model}:${tag}`,
        params: parseParamCount(cfg.model_type),
        quant: cfg.file_type ?? null,
        sizeGiB: Math.round((size / GiB) * 10) / 10,
        kind: EMBEDDING_FAMILIES.test(family) || /embed/i.test(model) ? "embedding" : "llm",
        moe: /moe/i.test(family) || /a\d+(\.\d+)?b/i.test(model),
        installedAt: fs.statSync(file).mtime.toISOString(),
      });
    } catch {
      /* manifeste illisible : ignoré */
    }
  }
  return out.sort((a, b) => b.sizeGiB - a.sizeGiB);
}

// --- Le modèle tiendra-t-il ? ------------------------------------------------------------

/** Taille en Q4_K_M (≈ 5 bits par paramètre) plus le contexte (≈ 1,5 Gio). Pure, testée. */
export function q4GiB(params: number): number {
  return (params * 5) / 8 / GiB + 1.5;
}

export type Fit = "vram" | "mixte" | "trop";

/**
 * - vram : tout tient sur la carte graphique → rapide ;
 * - mixte : déborde en mémoire vive → lent, sauf un MoE (peu de paramètres actifs) ;
 * - trop : au-delà de la carte + 70 % de la mémoire vive.
 * Pure, testée.
 */
export function fitOn(params: number, hw: Hardware): { fit: Fit; needGiB: number } {
  const need = q4GiB(params);
  const vram = Math.max(0, hw.vramGiB - 0.8); // l'affichage du bureau garde un peu de mémoire graphique
  if (need <= vram) return { fit: "vram", needGiB: need };
  if (need <= vram + hw.ramGiB * 0.7) return { fit: "mixte", needGiB: need };
  return { fit: "trop", needGiB: need };
}

/** Type d'un modèle du Radar d'après sa tâche Hugging Face. Pure. */
export function kindOfTask(task: string | null | undefined): ModelKind {
  if (task === "text-generation" || task === "image-text-to-text") return "llm";
  if (task === "feature-extraction" || task === "sentence-similarity") return "embedding";
  return "autre";
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Rapport avec tes modèles : déjà installé, ou à comparer avec l'un d'eux (même usage,
 * taille voisine, sorti après ton téléchargement). On ne prétend pas qu'il est « meilleur » :
 * seulement qu'il mérite d'être essayé à côté. Pure, testée.
 */
export function compareToLocal(
  m: { id: string; params: number | null; kind: ModelKind; createdAt: string | null; exact?: boolean },
  locals: readonly LocalModel[],
): { installed: LocalModel | null; rival: LocalModel | null } {
  const short = norm(m.id.split("/").at(-1)!.replace(/[-_.]?(gguf|instruct|it|chat|hf)$/i, ""));
  // Nom Ollama : correspondance exacte (« nomic-embed-text-v2-moe » n'est pas « nomic-embed-text »).
  const installed = locals.find((l) => {
    if (m.exact) return l.name.split(":")[0] === m.id;
    const n = norm(l.name.split(":")[0]!);
    return n.length >= 4 && (short === n || short.startsWith(n) || n.startsWith(short));
  });
  if (installed) return { installed, rival: null };
  if (!m.params || m.kind === "autre") return { installed: null, rival: null };
  const rival =
    locals.find(
      (l) =>
        l.kind === m.kind &&
        l.params !== null &&
        m.params! >= l.params * 0.5 &&
        m.params! <= l.params * 1.6 &&
        (!m.createdAt || new Date(m.createdAt).getTime() > new Date(l.installedAt).getTime() - 30 * 86_400_000),
    ) ?? null;
  return { installed: null, rival };
}

// --- Repères du Radar -------------------------------------------------------------------

export interface PcBadge {
  readonly text: string;
  readonly tone: "ok" | "warn" | "muted";
  readonly title?: string;
}

const gb = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
const pcount = (n: number) => (n >= 1e9 ? `${gb(n / 1e9)}B` : `${gb(n / 1e6)}M`);

/**
 * Taille à conseiller parmi celles proposées : la plus grande qui tient sur la carte,
 * sinon la plus petite. Pure, testée.
 */
export function bestSize<T extends { params: number }>(sizes: readonly T[], hw: Hardware): T | null {
  const sorted = [...sizes].sort((a, b) => a.params - b.params);
  return sorted.filter((x) => fitOn(x.params, hw).fit === "vram").at(-1) ?? sorted[0] ?? null;
}

/** Repères « pour ton PC » d'un modèle (Ollama : une entrée par taille proposée). Pure, testée. */
export function pcBadges(
  m: {
    id: string;
    createdAt: string | null;
    model: { params: number | null; moe: boolean; task: string | null; sizes?: ReadonlyArray<{ label: string; params: number }> } | null | undefined;
  },
  hw: Hardware,
  locals: readonly LocalModel[],
): PcBadge[] {
  if (!m.model) return [];
  const kind = kindOfTask(m.model.task);
  const size = m.model.sizes?.length ? bestSize(m.model.sizes, hw) : null;
  const params = size?.params ?? m.model.params;
  const { installed, rival } = compareToLocal({ id: m.id, params, kind, createdAt: m.createdAt, exact: Boolean(m.model.sizes) }, locals);
  if (installed) {
    return [{ text: "Installé chez toi", tone: "ok", title: `${installed.name} dans Ollama (${installed.quant ?? "?"}, ${gb(installed.sizeGiB)} Gio)` }];
  }
  if (!params || kind === "autre" || (!hw.vramGiB && !hw.ramGiB)) return [];
  const { fit, needGiB } = fitOn(params, hw);
  const tag = size && m.model.sizes!.length > 1 ? ` en ${size.label}` : "";
  const need = `≈ ${gb(needGiB)} Gio en Q4`;
  const out: PcBadge[] = [];
  if (fit === "vram") out.push({ text: `Rapide sur ton PC${tag}`, tone: "ok", title: `${need} : tient dans les ${gb(hw.vramGiB)} Gio de ta carte` });
  else if (fit === "mixte" && m.model.moe)
    out.push({ text: `Possible sur ton PC${tag} (MoE)`, tone: "ok", title: `${need} : déborde en mémoire vive, mais un MoE n'active qu'une partie de ses paramètres` });
  else if (fit === "mixte") out.push({ text: `Lent sur ton PC${tag}`, tone: "warn", title: `${need} : déborde de ta carte (${gb(hw.vramGiB)} Gio) vers la mémoire vive` });
  else out.push({ text: "Trop gros pour ton PC", tone: "muted", title: `${need} : plus que ta carte et ta mémoire vive réunies` });
  if (rival && fit !== "trop") {
    out.push({
      text: `À comparer à ton ${rival.name}`,
      tone: "ok",
      title: `Même usage, taille voisine (${pcount(params)} contre ${rival.params ? pcount(rival.params) : "?"}), plus récent que ton modèle`,
    });
  }
  return out;
}
