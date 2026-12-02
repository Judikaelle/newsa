import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db";
import { createRunsRepo } from "@/lib/repo/runs";
import { createWatchesRepo } from "@/lib/repo/watches";
import { enqueueDueWatches } from "@/lib/jobs/background";

function repos() {
  const db = openDatabase(":memory:");
  return { runs: createRunsRepo(db), watches: createWatchesRepo(db) };
}

describe("runs", () => {
  it("cycle de vie : file → collecte → terminé", () => {
    const { runs } = repos();
    const r = runs.create({ kind: "research", topic: "Godot", options: { depth: "quick", days: 30 } });
    expect(r.status).toBe("queued");
    const claimed = runs.claimNext();
    expect(claimed?.id).toBe(r.id);
    expect(claimed?.status).toBe("collecting");
    expect(runs.claimNext()).toBeUndefined();
    runs.appendLog(r.id, "ligne 1");
    runs.complete(r.id, "# Brief", "none");
    const done = runs.get(r.id);
    expect(done?.status).toBe("done");
    expect(done?.log).toContain("ligne 1");
    expect(runs.list()[0]?.briefMd).toBeNull(); // les listes n'embarquent pas le contenu
  });
  it("remet en file les runs interrompus", () => {
    const { runs } = repos();
    runs.create({ kind: "discover", topic: "", options: { shallow: true } });
    runs.claimNext();
    expect(runs.requeueInterrupted()).toBe(1);
    expect(runs.claimNext()).toBeDefined();
  });
  it("borne la taille du journal", () => {
    const { runs } = repos();
    const r = runs.create({ kind: "research", topic: "x", options: { depth: "quick", days: 30 } });
    for (let i = 0; i < 2000; i++) runs.appendLog(r.id, `ligne ${i} ${"x".repeat(20)}`);
    const log = runs.get(r.id)?.log ?? "";
    expect(log.length).toBeLessThanOrEqual(20_000);
    expect(log).toContain("ligne 1999");
  });
});

describe("veilles", () => {
  it("met en file les veilles échues une seule fois", () => {
    const { runs, watches } = repos();
    const t0 = new Date(2026, 11, 1, 6, 0);
    const w = watches.create({ topic: "Ableton Live 13", frequency: "daily", hour: 8, weekday: 0, depth: "default" }, t0);
    expect(enqueueDueWatches(watches, runs, new Date(2026, 11, 1, 7, 59))).toBe(0);
    const t1 = new Date(2026, 11, 1, 8, 1);
    expect(enqueueDueWatches(watches, runs, t1)).toBe(1);
    expect(enqueueDueWatches(watches, runs, t1)).toBe(0);
    expect(watches.get(w.id)?.nextRunAt).toBe(new Date(2026, 11, 2, 8).toISOString());
    const run = runs.list({ watchId: w.id })[0];
    expect(run?.topic).toBe("Ableton Live 13");
    // Veille quotidienne : on ne cherche que sur les derniers jours, pas 30.
    expect(run?.options).toEqual({ depth: "default", days: 3 });
  });
  it("veille hebdomadaire : fenêtre de 10 jours", () => {
    const { runs, watches } = repos();
    const t0 = new Date(2026, 11, 1, 6, 0); // mardi
    const w = watches.create({ topic: "Bitwig", frequency: "weekly", hour: 8, weekday: 2, depth: "quick" }, t0);
    expect(enqueueDueWatches(watches, runs, new Date(2026, 11, 1, 8, 1))).toBe(1);
    expect(runs.list({ watchId: w.id })[0]?.options).toEqual({ depth: "quick", days: 10 });
  });
  it("ignore les veilles désactivées et retrouve le brief précédent", () => {
    const { runs, watches } = repos();
    const w = watches.create({ topic: "VST", frequency: "weekly", hour: 9, weekday: 1, depth: "quick" });
    watches.setEnabled(w.id, false);
    expect(watches.due(new Date(Date.now() + 30 * 86400_000))).toHaveLength(0);
    const r1 = runs.create({ kind: "research", topic: "VST", options: { depth: "quick", days: 30 }, watchId: w.id });
    runs.claimNext();
    runs.complete(r1.id, "# Semaine 1", "claude-code");
    const r2 = runs.create({ kind: "research", topic: "VST", options: { depth: "quick", days: 30 }, watchId: w.id });
    expect(runs.lastBriefForWatch(w.id, r2.id)?.markdown).toBe("# Semaine 1");
  });
});

describe("historique et modification", () => {
  it("recherche dans les sujets et les briefs", () => {
    const { runs } = repos();
    const a = runs.create({ kind: "research", topic: "Godot 4", options: { depth: "quick", days: 7 } });
    runs.claimNext();
    runs.complete(a.id, "# Brief\nLe moteur 100% libre", "none");
    runs.create({ kind: "research", topic: "Ableton", options: { depth: "quick", days: 7 } });
    expect(runs.search("godot").map((r) => r.topic)).toEqual(["Godot 4"]);
    expect(runs.search("100%").map((r) => r.topic)).toEqual(["Godot 4"]); // % échappé
    expect(runs.search("libre", { kind: "discover" })).toHaveLength(0);
  });
  it("modifie une veille et recalcule l'échéance", () => {
    const { watches } = repos();
    const t0 = new Date(2026, 11, 1, 6, 0);
    const w = watches.create({ topic: "Godot", frequency: "daily", hour: 8, weekday: 0, depth: "quick" }, t0);
    const u = watches.update(w.id, { topic: "Godot 4.6", frequency: "weekly", hour: 9, weekday: 5, depth: "deep" }, t0);
    expect(u).toMatchObject({ topic: "Godot 4.6", frequency: "weekly", depth: "deep", nextRunAt: new Date(2026, 11, 4, 9).toISOString() });
  });
});

describe("préférences de lecture", async () => {
  const { createReadingPrefsRepo } = await import("@/lib/repo/reading-prefs");
  const { openDatabase } = await import("@/lib/db");
  it("masquages avec durée, surlignage, fiches", () => {
    const p = createReadingPrefsRepo(openDatabase(":memory:"));
    const t0 = new Date("2026-12-02T08:00:00Z");
    p.mute("mot", "F1", "F1", 7, t0);
    p.mute("sujet", "abc123", "Sarkozy", null, t0);
    expect(p.activeMutes(t0).map((m) => m.label).sort()).toEqual(["F1", "Sarkozy"]);
    expect(p.activeMutes(new Date("2026-12-10T08:00:00Z")).map((m) => m.label)).toEqual(["Sarkozy"]);
    expect(p.purgeExpired(new Date("2026-12-10T08:00:00Z"))).toBe(1);
    p.setHighlights(["Godot", " godot ", "x", "Nvidia"]);
    expect(p.highlights()).toEqual(["Godot", "Nvidia"]);
    p.saveSheet("k1", "france", "# A");
    p.saveSheet("k1", "france", "# B");
    expect(p.sheet("k1")?.markdown).toBe("# B");
  });
});
