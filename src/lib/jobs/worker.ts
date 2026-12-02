import { CANCELLED_MESSAGE, RunCancelledError } from "../cancel";
import { config } from "../config";
import { searchPress, type PressHit } from "../presse/search";
import { parseResearchJson } from "../engine/schema";
import { runResearch } from "../engine/runner";
import { parseTrendsJson } from "../trends/report";
import { runTrends } from "../trends/run";
import { notifyRunFinished } from "../notify";
import { getSynthesizer, rawSynthesizer } from "../synth";
import type { DiscoverOptions, ResearchOptions, Run } from "../types";
import type { RunsRepo } from "../repo/runs";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

const checkNotCancelled = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new RunCancelledError();
};

/** Exécute un run déjà « réclamé » (statut collecting). Ne lève jamais. */
export async function executeRun(run: Run, runs: RunsRepo, signal?: AbortSignal): Promise<void> {
  const log = (line: string) => runs.appendLog(run.id, line);
  try {
    checkNotCancelled(signal);
    if (run.kind === "discover") {
      const raw = await runTrends(run.topic, run.options as DiscoverOptions, log, signal);
      checkNotCancelled(signal);
      parseTrendsJson(raw); // valide les contrats avant d'enregistrer
      runs.saveReport(run.id, raw);
      runs.complete(run.id, null, null);
      return;
    }

    // La presse (Google News + flux) en parallèle des réseaux : les faits, pas seulement les réactions.
    const opts = run.options as ResearchOptions;
    const pressP: Promise<PressHit[]> = config().mock
      ? Promise.resolve([])
      : searchPress(run.topic, opts.days, signal)
          .then((r) => {
            log(`[Presse] ${r.hits.length} articles sur ${opts.days} jours${r.errors.length ? ` (${r.errors.join(" ; ")})` : ""}.`);
            return r.hits;
          })
          .catch((e) => {
            if (signal?.aborted) throw e;
            log(`[Presse] Recherche impossible : ${errMsg(e)}`);
            return [];
          });
    const raw = await runResearch(run.topic, opts, log, signal);
    const press = await pressP;
    checkNotCancelled(signal);
    if (press.length) runs.savePress(run.id, JSON.stringify(press));
    const parsed = parseResearchJson(raw);
    runs.saveReport(run.id, raw);
    runs.setStatus(run.id, "synthesizing");

    const previousBrief = run.watchId ? runs.lastBriefForWatch(run.watchId, run.id) : undefined;
    const synth = getSynthesizer();
    try {
      const brief = await synth.synthesize({ topic: run.topic, parsed, previousBrief, onLog: log, signal, press });
      checkNotCancelled(signal);
      runs.complete(run.id, brief, synth.name);
    } catch (e) {
      if (signal?.aborted || e instanceof RunCancelledError) throw e;
      // La collecte a réussi : on garde un brief brut plutôt que de tout perdre.
      log(`[Newsa] Synthèse impossible, brief brut utilisé : ${errMsg(e)}`);
      const brief = await rawSynthesizer.synthesize({ topic: run.topic, parsed, press });
      runs.complete(run.id, brief, rawSynthesizer.name, `Synthèse IA indisponible : ${errMsg(e)}`);
    }
  } catch (e) {
    if (signal?.aborted || e instanceof RunCancelledError) {
      log("[Newsa] Annulé.");
      runs.fail(run.id, CANCELLED_MESSAGE);
    } else {
      runs.fail(run.id, errMsg(e));
    }
  }
}

/**
 * File d'exécution séquentielle (un run à la fois) : le moteur interroge déjà
 * de nombreuses sources en parallèle, inutile de multiplier la charge.
 */
export class Worker {
  private running = false;
  private wakeRequested = false;
  private current: { id: string; controller: AbortController } | undefined;

  constructor(private readonly runs: RunsRepo) {}

  wake(): void {
    if (this.running) {
      this.wakeRequested = true;
      return;
    }
    void this.drain();
  }

  /**
   * Annule un run : retiré de la file s'il attend, processus arrêté s'il tourne.
   * Renvoie false si le run est déjà terminé ou introuvable.
   */
  cancel(id: string): boolean {
    if (this.current?.id === id) {
      this.current.controller.abort();
      return true;
    }
    if (this.runs.cancelQueued(id, CANCELLED_MESSAGE)) return true;
    // Run « en cours » qu'aucune file ne porte (cas anormal) : on le clôt.
    const run = this.runs.get(id);
    if (run && (run.status === "collecting" || run.status === "synthesizing")) {
      this.runs.fail(id, CANCELLED_MESSAGE);
      return true;
    }
    return false;
  }

  private async drain(): Promise<void> {
    this.running = true;
    try {
      do {
        this.wakeRequested = false;
        let run: Run | undefined;
        while ((run = this.runs.claimNext())) {
          const controller = new AbortController();
          this.current = { id: run.id, controller };
          try {
            await executeRun(run, this.runs, controller.signal);
          } finally {
            this.current = undefined;
          }
          const finished = this.runs.get(run.id);
          if (finished) notifyRunFinished(finished);
        }
      } while (this.wakeRequested);
    } finally {
      this.running = false;
    }
  }
}
