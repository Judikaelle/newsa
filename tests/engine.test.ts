import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { discoverArgs, researchArgs } from "@/lib/engine/runner";
import { parseDiscoveryJson, parseResearchJson, reportsOf } from "@/lib/engine/schema";

const fixture = (n: string) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("arguments du moteur", () => {
  it("protège le sujet derrière -- et désactive les cookies navigateur", () => {
    const args = researchArgs("--evil topic", { depth: "quick", days: 14 }, false);
    expect(args.slice(-2)).toEqual(["--", "--evil topic"]);
    expect(args).toContain("--no-browser-cookies");
    expect(args).toContain("--quick");
    expect(args).not.toContain("--mock");
    expect(args[args.indexOf("--days") + 1]).toBe("14");
  });
  it("profondeur par défaut : ni --quick ni --deep", () => {
    const args = researchArgs("x", { depth: "default", days: 30 }, true);
    expect(args).not.toContain("--quick");
    expect(args).not.toContain("--deep");
    expect(args).toContain("--mock");
  });
  it("discover : domaine optionnel", () => {
    expect(discoverArgs("", { shallow: false }, false)).toContain("--discover");
    expect(discoverArgs(" AI agents ", { shallow: true }, false)).toEqual(
      expect.arrayContaining(["--discover=AI agents", "--discover-shallow"]),
    );
  });
});

describe("contrats JSON", () => {
  it("parse un rapport simple", () => {
    const parsed = parseResearchJson(fixture("research.json"));
    expect(parsed.kind).toBe("single");
    const report = reportsOf(parsed)[0]?.report;
    expect(report?.results.length).toBeGreaterThan(0);
    expect(report?.clusters.length).toBeGreaterThan(0);
  });
  it("parse une comparaison", () => {
    const parsed = parseResearchJson(fixture("comparison.json"));
    expect(parsed.kind).toBe("comparison");
    expect(reportsOf(parsed).map((r) => r.label)).toEqual(["Cursor", "Windsurf"]);
  });
  it("parse un balayage de tendances", () => {
    const d = parseDiscoveryJson(fixture("discovery.json"));
    expect(d.kind).toBe("discovery");
    expect(d.results[0]?.topic).toBeTruthy();
  });
  it("refuse une version majeure inconnue", () => {
    const bad = JSON.stringify({ ...JSON.parse(fixture("research.json")), schema_version: "2.0" });
    expect(() => parseResearchJson(bad)).toThrow();
  });
});

describe("diagnostic détaillé", async () => {
  const { summarizeDoctor } = await import("@/lib/engine/runner");
  it("un état par source et la correction suggérée", () => {
    const s = summarizeDoctor({
      sources: {
        web: { audit_state: "not-working", backends: [{ fix: "" }, { fix: "set BRAVE_API_KEY" }] },
        reddit: { audit_state: "working", backends: [] },
        foo: { audit_state: "bizarre" },
      },
    });
    expect(s).toEqual([
      { name: "foo", audit: "other", detail: "", fix: "" },
      { name: "reddit", audit: "working", detail: "", fix: "" },
      { name: "web", audit: "not-working", detail: "", fix: "set BRAVE_API_KEY" },
    ]);
  });
});

describe("mise à jour du moteur", async () => {
  const { compareTags, latestTag } = await import("@/lib/engine/update");
  it("compare les versions et trouve la dernière stable", () => {
    expect(compareTags("v4.10.0", "v4.9.9")).toBeGreaterThan(0);
    expect(compareTags("v4.8.1", "v4.8.1")).toBe(0);
    const ls = "a\trefs/tags/v4.8.1\nb\trefs/tags/v4.10.0\nc\trefs/tags/v5.0.0-beta\nd\trefs/tags/v4.9.0\n";
    expect(latestTag(ls)).toBe("v4.10.0");
    expect(latestTag("")).toBeNull();
  });
});
