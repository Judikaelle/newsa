import type { RunStatus } from "./types";

/**
 * Progression lisible d'une recherche ou d'un relevé, déduite des journaux :
 * étapes (préparation, collecte, rédaction) et état de chaque source.
 */

export type StepState = "todo" | "active" | "done";

export interface Step {
  readonly label: string;
  readonly state: StepState;
}

export interface SourceProgress {
  readonly label: string;
  readonly state: "active" | "done" | "failed";
  readonly count?: number;
}

export interface Progress {
  readonly steps: Step[];
  readonly sources: SourceProgress[];
}

/** Préfixe de journal du moteur → source. */
const ENGINE_SOURCES: ReadonlyArray<[RegExp, string]> = [
  [/^\[(HN|HackerNews)/i, "Hacker News"],
  [/^\[Reddit/i, "Reddit"],
  [/^\[(YouTube|YT)/i, "YouTube"],
  [/^\[TikTok/i, "TikTok"],
  [/^\[Instagram/i, "Instagram"],
  [/^\[(X|Bird|XAI|Xquik)\b/i, "X"],
  [/^\[(Web|Brave|Exa|Serper|Grounding|Parallel)/i, "Web"],
  [/^\[Polymarket/i, "Polymarket"],
  [/^\[(GitHub|GH)\b/i, "GitHub"],
  [/^\[Jobs/i, "Offres d'emploi"],
  [/^\[Bluesky/i, "Bluesky"],
  [/^\[Threads/i, "Threads"],
  [/^\[LinkedIn/i, "LinkedIn"],
  [/^\[Digg/i, "Digg"],
  [/^\[Techmeme/i, "Techmeme"],
  [/^\[arXiv/i, "arXiv"],
];

/** Bilan final du moteur : « Reddit: 0 threads, HN: 1 story, Web: 0 results ». */
const SUMMARY_ALIASES: Readonly<Record<string, string>> = { HN: "Hacker News", Jobs: "Offres d'emploi" };

export function researchProgress(lines: readonly string[], status: RunStatus): Progress {
  const seen = new Map<string, SourceProgress>();
  let planned = false;
  let collected = false;
  for (const line of lines) {
    if (/^\[(Planner|Resolve|last30days)\]/.test(line)) planned = true;
    for (const [re, label] of ENGINE_SOURCES) {
      if (re.test(line) && !seen.has(label)) seen.set(label, { label, state: "active" });
    }
    const press = line.match(/^\[Presse\] (\d+) articles/);
    if (press) seen.set("Presse", { label: "Presse", state: "done", count: Number(press[1]) });
    const done = line.match(/Research complete[^-]*-\s*(.*)$/);
    if (done?.[1]) {
      collected = true;
      for (const part of done[1].split(",")) {
        const m = part.trim().match(/^([^:]+):\s*(\d+)/);
        if (!m) continue;
        const label = SUMMARY_ALIASES[m[1]!.trim()] ?? m[1]!.trim();
        seen.set(label, { label, state: "done", count: Number(m[2]) });
      }
    }
  }
  if (collected || status === "synthesizing" || status === "done") {
    for (const [k, v] of seen) if (v.state === "active") seen.set(k, { ...v, state: "done" });
  }
  const after = (s: RunStatus[]) => s.includes(status);
  const steps: Step[] = [
    { label: "Préparation", state: planned || after(["synthesizing", "done"]) ? "done" : status === "collecting" ? "active" : "todo" },
    { label: "Collecte des sources", state: collected || after(["synthesizing", "done"]) ? "done" : planned ? "active" : "todo" },
    { label: "Rédaction par Claude", state: status === "done" ? "done" : status === "synthesizing" ? "active" : "todo" },
  ];
  return { steps, sources: [...seen.values()] };
}

/** Progression d'un relevé de tendances, d'après les lignes « [signal] N éléments | échec : … ». */
export function snapshotProgress(lines: readonly string[], labels: Readonly<Record<string, string>>): Progress {
  const sources = new Map<string, SourceProgress>();
  let fusing = false;
  let finished = false;
  for (const line of lines) {
    const m = line.match(/^\[([a-z]+)\]\s+(?:(\d+) éléments|échec)/);
    if (m && labels[m[1]!]) {
      sources.set(m[1]!, m[2] !== undefined ? { label: labels[m[1]!]!, state: "done", count: Number(m[2]) } : { label: labels[m[1]!]!, state: "failed" });
    }
    if (/^\[Tableau\] Fusion/.test(line)) fusing = true;
    if (/^\[Tableau\] (\d+ sujets|Échec)/.test(line)) finished = true;
  }
  return {
    steps: [
      { label: "Collecte des signaux", state: fusing || finished ? "done" : "active" },
      { label: "Regroupement par Claude", state: finished ? "done" : fusing ? "active" : "todo" },
    ],
    sources: [...sources.values()],
  };
}
