import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Bout en bout : vrai moteur last30days en mode --mock + faux binaire Claude Code.
 * Ignoré si le moteur n'est pas installé (npm run setup).
 */
const engineDir = process.env.NEWSA_TEST_ENGINE_DIR ?? path.resolve("engine");
const hasEngine = fs.existsSync(path.join(engineDir, "skills/last30days/scripts/last30days.py"));

describe.skipIf(!hasEngine)("pipeline complet (moteur --mock)", () => {
  beforeAll(() => {
    vi.resetModules();
    Object.assign(process.env, {
      NEWSA_ENGINE_DIR: engineDir,
      NEWSA_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "newsa-test-")),
      NEWSA_MOCK: "1",
      NEWSA_SYNTH_PROVIDER: "claude-code",
      NEWSA_CLAUDE_BIN: path.resolve("tests/fixtures/fake-claude.sh"),
      NEWSA_PYTHON: process.env.NEWSA_PYTHON ?? "python3",
    });
  });

  it("recherche → synthèse Claude Code → brief", async () => {
    const { openDatabase } = await import("@/lib/db");
    const { createRunsRepo } = await import("@/lib/repo/runs");
    const { executeRun } = await import("@/lib/jobs/worker");
    const runs = createRunsRepo(openDatabase(":memory:"));
    runs.create({ kind: "research", topic: "Godot 4.6", options: { depth: "quick", days: 30 } });
    const run = runs.claimNext()!;
    await executeRun(run, runs);
    const done = runs.get(run.id)!;
    expect(done.error).toBeNull();
    expect(done.status).toBe("done");
    expect(done.synthProvider).toBe("claude-code");
    expect(done.briefMd).toContain("# Brief de test");
    expect(done.reportJson).toContain('"schema_version"');
    expect(done.log).toContain("Synthèse avec Claude Code");
  }, 60_000);

  it("bascule sur le brief brut si Claude Code est absent", async () => {
    process.env.NEWSA_CLAUDE_BIN = "/nonexistent/claude";
    vi.resetModules();
    const { openDatabase } = await import("@/lib/db");
    const { createRunsRepo } = await import("@/lib/repo/runs");
    const { executeRun } = await import("@/lib/jobs/worker");
    const runs = createRunsRepo(openDatabase(":memory:"));
    runs.create({ kind: "research", topic: "Cursor vs Windsurf", options: { depth: "quick", days: 30 } });
    const run = runs.claimNext()!;
    await executeRun(run, runs);
    const done = runs.get(run.id)!;
    expect(done.status).toBe("done");
    expect(done.synthProvider).toBe("none");
    expect(done.error).toMatch(/Claude Code introuvable/);
    expect(done.briefMd).toContain("## Cursor");
  }, 60_000);

  it("tendances", async () => {
    vi.resetModules();
    const { openDatabase } = await import("@/lib/db");
    const { createRunsRepo } = await import("@/lib/repo/runs");
    const { executeRun } = await import("@/lib/jobs/worker");
    const runs = createRunsRepo(openDatabase(":memory:"));
    runs.create({ kind: "discover", topic: "", options: { shallow: true, zone: "france", theme: "politique" } });
    const run = runs.claimNext()!;
    await executeRun(run, runs);
    const done = runs.get(run.id)!;
    expect(done.error).toBeNull();
    expect(done.reportJson).toContain('"kind": "discovery"');
    expect(done.reportJson).toContain('"kind": "presse"');
  }, 60_000);
});
