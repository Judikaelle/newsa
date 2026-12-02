import { readingPrefsRepo, runsRepo, watchesRepo } from "../repo";
import { pruneUsage } from "../usage";
import type { RunsRepo } from "../repo/runs";
import type { WatchesRepo } from "../repo/watches";
import type { Depth, DiscoverOptions } from "../types";
import { watchWindowDays } from "./schedule";
import { Worker } from "./worker";
import { startDashboard } from "../dashboard/scheduler";
import { backupDatabase } from "../backup";
import { config } from "../config";
import { db } from "../db";
import path from "node:path";
import { checkEngineIfStale } from "../engine/update";

/** Sauvegarde du jour (sans effet si elle existe déjà). Ne lève jamais. */
function dailyBackup(): void {
  try {
    const file = backupDatabase(db(), path.join(config().dataDir, "sauvegardes"));
    if (file) console.info(`[newsa] sauvegarde : ${file}`);
  } catch (e) {
    console.error("[newsa] sauvegarde impossible :", e);
  }
}

const TICK_MS = 60_000;

/** Met en file les veilles arrivées à échéance. Exporté pour les tests. */
export function enqueueDueWatches(watches: WatchesRepo, runs: RunsRepo, now: Date = new Date()): number {
  let n = 0;
  for (const w of watches.due(now)) {
    watches.markTriggered(w.id, now);
    if (runs.hasPendingForWatch(w.id)) continue;
    runs.create({ kind: "research", topic: w.topic, options: { depth: w.depth, days: watchWindowDays(w.frequency) }, watchId: w.id });
    n++;
  }
  return n;
}

interface Background {
  readonly worker: Worker;
  readonly timer: NodeJS.Timeout;
}

const g = globalThis as unknown as { __newsaBackground?: Background };

/** Démarre (une seule fois par processus) la file d'exécution et le planificateur. */
export function startBackground(): Background {
  if (g.__newsaBackground) return g.__newsaBackground;
  const runs = runsRepo();
  const watches = watchesRepo();
  const worker = new Worker(runs);

  runs.compactOldLogs();
  readingPrefsRepo().purgeExpired();
  pruneUsage();
  const requeued = runs.requeueInterrupted();
  if (requeued) console.info(`[newsa] ${requeued} run(s) interrompu(s) remis en file`);

  const tick = () => {
    try {
      if (enqueueDueWatches(watches, runs) > 0) worker.wake();
    } catch (e) {
      console.error("[newsa] planificateur :", e);
    }
    dailyBackup();
    checkEngineIfStale();
  };
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  tick();
  worker.wake();
  startDashboard();

  g.__newsaBackground = { worker, timer };
  console.info("[newsa] file d'exécution et planificateur démarrés");
  return g.__newsaBackground;
}

/** Point d'entrée des actions : enfile un run et réveille la file. */
export function enqueueResearch(topic: string, depth: Depth, days: number, watchId: string | null = null) {
  const run = runsRepo().create({ kind: "research", topic, options: { depth, days }, watchId });
  startBackground().worker.wake();
  return run;
}

export function enqueueDiscover(domain: string, options: DiscoverOptions) {
  const run = runsRepo().create({ kind: "discover", topic: domain, options });
  startBackground().worker.wake();
  return run;
}

/** Annule un run (en file ou en cours). false s'il est déjà terminé. */
export function cancelRun(id: string): boolean {
  return startBackground().worker.cancel(id);
}
