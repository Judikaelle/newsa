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

describe("limites de l'abonnement Claude", async () => {
  const { parseClaudeOutput, parseRateLimits, claudeMeta, claudeArgs } = await import("@/lib/synth/claude-code");
  const stream = [
    '{"type":"system","subtype":"init"}',
    '{"type":"assistant","message":{}}',
    '{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","unifiedWindows":{"five_hour":{"utilization":0.32,"resetsAt":1796211600,"status":"allowed"},"seven_day":{"utilization":0.25,"resetsAt":1796511600,"status":"allowed"}}}}',
    '{"type":"result","subtype":"success","is_error":false,"result":" # Ok ","duration_ms":3135,"usage":{"input_tokens":2,"output_tokens":4}}',
  ].join("\n");
  it("le flux détaillé donne le résultat, le volume et les deux fenêtres", () => {
    expect(parseClaudeOutput(stream)).toBe("# Ok");
    expect(claudeMeta(stream)).toEqual({ inputTokens: 2, outputTokens: 4, durationMs: 3135 });
    expect(parseRateLimits(stream)).toEqual({
      fiveHour: { utilization: 0.32, resetsAt: new Date(1796211600 * 1000).toISOString() },
      sevenDay: { utilization: 0.25, resetsAt: new Date(1796511600 * 1000).toISOString() },
    });
  });
  it("l'ancien format (un seul objet) reste lu ; pas de limites s'il n'y en a pas", () => {
    expect(parseClaudeOutput('{"type":"result","is_error":false,"result":"ok"}')).toBe("ok");
    expect(parseRateLimits('{"type":"result","result":"ok"}')).toBeNull();
    expect(() => parseClaudeOutput('{"type":"result","is_error":true,"result":"Not logged in"}')).toThrow(/Not logged in/);
  });
  it("Claude Code est appelé en flux détaillé", () => {
    const a = claudeArgs(undefined);
    expect(a[a.indexOf("--output-format") + 1]).toBe("stream-json");
    expect(a).toContain("--verbose");
  });
});

describe("coûts estimés et avertissement", async () => {
  const { estimateCost, costText, budgetWarning } = await import("@/lib/costs");
  const { loadTrendsConfig } = await import("@/lib/trends/config");
  const { pruneUsage } = await import("@/lib/usage");
  const cfg = loadTrendsConfig("config/tendances.json");
  it("d'après la configuration : relevé, point du matin, brief", () => {
    expect(costText(estimateCost({ kind: "releve", zone: "monde" }, cfg))).toBe("≈ 2 appels Claude · 3 crédits");
    expect(costText(estimateCost({ kind: "matin" }, cfg))).toBe("≈ 6 appels Claude · 6 crédits");
    expect(costText(estimateCost({ kind: "brief" }, cfg))).toBe("≈ 1 appel Claude · 0 à 10 crédits");
    expect(costText(estimateCost({ kind: "fiche" }, cfg))).toBe("≈ 1 appel Claude");
    // Sans IA : seulement les crédits, ou rien ; une IA locale garde son propre nom.
    expect(costText(estimateCost({ kind: "releve", zone: "monde" }, cfg), null)).toBe("≈ 3 crédits");
    expect(costText(estimateCost({ kind: "fiche" }, cfg), null)).toBeNull();
    expect(costText(estimateCost({ kind: "fiche" }, cfg), { label: "IA locale" })).toBe("≈ 1 appel IA locale");
  });
  it("avertit au-delà de 90 %, ignore une mesure périmée", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    const w = (u: number, reset: string) => ({ utilization: u, resetsAt: reset });
    expect(budgetWarning({ fiveHour: w(0.92, "2026-12-02T11:40:00Z"), sevenDay: w(0.3, "2026-12-06T23:00:00Z"), at: "" }, now)).toMatch(/^Ta session Claude est à 92 % : l'action risque d'échouer \(brief sans IA\), réinitialisation à \d\d:40\.$/);
    expect(budgetWarning({ fiveHour: w(0.95, "2026-12-02T09:00:00Z"), sevenDay: w(0.3, "2026-12-06T23:00:00Z"), at: "" }, now)).toBeNull(); // déjà réinitialisée
    expect(budgetWarning({ fiveHour: w(0.5, "2026-12-02T11:40:00Z"), sevenDay: w(0.93, "2026-12-06T23:00:00Z"), at: "" }, now)).toMatch(/^Ta semaine Claude est à 93 %/);
    expect(budgetWarning(null, now)).toBeNull();
  });
  it("le journal de consommation est élagué au-delà de 90 jours", () => {
    const db = openDatabase(":memory:");
    recordUsage({ service: "claude", purpose: "x", units: 1, ok: true }, db, new Date("2026-08-01T00:00:00Z"));
    recordUsage({ service: "claude", purpose: "x", units: 1, ok: true }, db, new Date("2026-11-30T00:00:00Z"));
    expect(pruneUsage(90, db, new Date("2026-12-02T00:00:00Z"))).toBe(1);
  });
});
