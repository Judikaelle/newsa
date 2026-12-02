import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db";
import { claudeMeta } from "@/lib/synth/claude-code";
import { recordUsage, usageSummary } from "@/lib/usage";

describe("consommation", () => {
  it("jour, semaine, mois, usages et courbe sur 14 jours", () => {
    const db = openDatabase(":memory:");
    const now = new Date(2026, 11, 2, 15);
    const at = (daysAgo: number) => new Date(2026, 11, 2 - daysAgo, 10);
    recordUsage({ service: "claude", purpose: "brief", units: 1, ok: true, detail: { inputTokens: 1000, outputTokens: 200 } }, db, at(0));
    recordUsage({ service: "claude", purpose: "brief", units: 1, ok: false }, db, at(2));
    recordUsage({ service: "claude", purpose: "fiche de sujet", units: 1, ok: true }, db, at(3));
    recordUsage({ service: "claude", purpose: "brief", units: 1, ok: true }, db, at(20));
    recordUsage({ service: "scrapecreators", purpose: "Reddit r/france", units: 1, ok: true }, db, at(0));
    recordUsage({ service: "scrapecreators", purpose: "Reddit r/france", units: 1, ok: true }, db, at(1));
    const s = usageSummary(db, now);
    expect(s.claude).toMatchObject({ today: 1, week: 3, month: 4, failedWeek: 1, tokensWeek: 1200 });
    expect(s.claude.byPurposeWeek).toEqual([{ purpose: "brief", calls: 2 }, { purpose: "fiche de sujet", calls: 1 }]);
    expect(s.scrapecreators).toMatchObject({ week: 2, month: 2 });
    expect(s.days).toHaveLength(14);
    expect(s.days.at(-1)).toEqual({ date: "2026-12-02", claude: 1, credits: 1 });
  });
  it("volume et durée lus dans la réponse de Claude Code, cache compris", () => {
    expect(claudeMeta('{"usage":{"input_tokens":2,"cache_creation_input_tokens":3961,"cache_read_input_tokens":649,"output_tokens":4},"duration_ms":3135}')).toEqual({
      inputTokens: 4612,
      outputTokens: 4,
      durationMs: 3135,
    });
    expect(claudeMeta("pas du json")).toEqual({});
  });
});
