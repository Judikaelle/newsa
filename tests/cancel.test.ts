import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db";
import { CANCELLED_MESSAGE, isCancelled } from "@/lib/cancel";
import { runProcess } from "@/lib/proc";
import { createRunsRepo } from "@/lib/repo/runs";
import { executeRun, Worker } from "@/lib/jobs/worker";

const newRuns = () => createRunsRepo(openDatabase(":memory:"));

describe("annulation", () => {
  it("runProcess : un signal d'abandon tue le processus et ses enfants", async () => {
    const ac = new AbortController();
    const started = Date.now();
    const p = runProcess("sh", ["-c", "sleep 30 & sleep 30; wait"], { timeoutMs: 60_000, signal: ac.signal });
    setTimeout(() => ac.abort(), 200);
    const res = await p;
    expect(res.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("runProcess : un signal déjà abandonné ne lance rien d'utile", async () => {
    const ac = new AbortController();
    ac.abort();
    const res = await runProcess("sleep", ["30"], { timeoutMs: 60_000, signal: ac.signal });
    expect(res.aborted).toBe(true);
  });

  it("un run en file est annulé sans être exécuté", () => {
    const runs = newRuns();
    const r = runs.create({ kind: "research", topic: "x", options: { depth: "quick", days: 3 } });
    const worker = new Worker(runs);
    expect(worker.cancel(r.id)).toBe(true);
    const after = runs.get(r.id)!;
    expect(after.status).toBe("failed");
    expect(isCancelled(after)).toBe(true);
    expect(runs.claimNext()).toBeUndefined();
  });

  it("executeRun avec un signal abandonné marque le run comme annulé", async () => {
    const runs = newRuns();
    runs.create({ kind: "research", topic: "x", options: { depth: "quick", days: 3 } });
    const run = runs.claimNext()!;
    const ac = new AbortController();
    ac.abort();
    await executeRun(run, runs, ac.signal);
    const after = runs.get(run.id)!;
    expect(after.status).toBe("failed");
    expect(after.error).toBe(CANCELLED_MESSAGE);
  });

  it("on ne peut pas annuler un run terminé", () => {
    const runs = newRuns();
    const r = runs.create({ kind: "research", topic: "x", options: { depth: "quick", days: 3 } });
    runs.claimNext();
    runs.complete(r.id, "# ok", "none");
    expect(new Worker(runs).cancel(r.id)).toBe(false);
    expect(runs.get(r.id)!.status).toBe("done");
  });
});
