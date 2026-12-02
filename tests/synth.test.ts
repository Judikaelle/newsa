import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseResearchJson } from "@/lib/engine/schema";
import { buildSynthesisPrompt, MAX_EVIDENCE_PER_REPORT } from "@/lib/synth/prompt";
import { claudeArgs, parseClaudeOutput } from "@/lib/synth/claude-code";
import { rawBrief } from "@/lib/synth/raw";

const fixture = (n: string) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("prompt de synthèse", () => {
  const parsed = parseResearchJson(fixture("research.json"));
  it("contient les preuves balisées et la langue", () => {
    const p = buildSynthesisPrompt({ topic: "AI coding agents", parsed, language: "français" });
    expect(p).toContain("<preuves>");
    expect(p).toContain("en français");
    expect(p).not.toContain("Nouveau depuis le dernier brief");
    expect((p.match(/^\[\d+\]/gm) ?? []).length).toBeLessThanOrEqual(MAX_EVIDENCE_PER_REPORT);
  });
  it("ajoute la section nouveautés quand un brief précédent existe", () => {
    const p = buildSynthesisPrompt({
      topic: "t",
      parsed,
      language: "français",
      previousBrief: { date: "2026-11-24T08:00:00Z", markdown: "# Ancien" },
    });
    expect(p).toContain("<brief_precedent>");
    expect(p).toContain("Nouveau depuis le dernier brief");
  });
  it("ajoute un tableau comparatif pour X vs Y", () => {
    const p = buildSynthesisPrompt({ topic: "Cursor vs Windsurf", parsed: parseResearchJson(fixture("comparison.json")), language: "français" });
    expect(p).toContain("Entité comparée : Cursor");
    expect(p).toContain("## Comparaison");
  });
});

describe("Claude Code", () => {
  it("désactive tous les outils et la persistance", () => {
    const a = claudeArgs(undefined);
    expect(a[a.indexOf("--tools") + 1]).toBe("");
    expect(a).toContain("--no-session-persistence");
    expect(a).toContain("--strict-mcp-config");
    expect(a[a.indexOf("--setting-sources") + 1]).toBe("user");
    expect(a).not.toContain("--model");
    expect(claudeArgs("opus")).toEqual(expect.arrayContaining(["--model", "opus"]));
  });
  it("lit la sortie JSON", () => {
    expect(parseClaudeOutput('{"type":"result","is_error":false,"result":" # Ok "}')).toBe("# Ok");
    expect(() => parseClaudeOutput('{"is_error":true,"result":"Not logged in"}')).toThrow(/Not logged in/);
    expect(() => parseClaudeOutput("pas du json")).toThrow();
  });
});

describe("brief brut", () => {
  it("liste les histoires avec leurs liens", () => {
    const md = rawBrief("AI coding agents", parseResearchJson(fixture("research.json")));
    expect(md).toContain("# AI coding agents");
    expect(md).toMatch(/\]\(https?:\/\//);
  });
});

describe("formatage", async () => {
  const { engagementParts, plural } = await import("@/lib/format");
  it("accorde le pluriel et traduit les compteurs", () => {
    expect(plural(1, "réaction", "réactions")).toBe("1 réaction");
    expect(plural(3, "réaction", "réactions")).toBe("3 réactions");
    expect(engagementParts({ open_roles: 2, score: 120, num_comments: 48 })).toEqual(["120 votes", "48 commentaires", "2 postes ouverts"]);
  });
});

describe("questions sur un brief", async () => {
  const { buildQuestionPrompt } = await import("@/lib/questions");
  it("brief, preuves, échanges précédents et question", () => {
    const p = buildQuestionPrompt(
      { topic: "AI coding agents", briefMd: "# Brief", reportJson: fixture("research.json") },
      [{ id: "1", runId: "r", question: "Avant ?", answer: "Réponse.", error: null, createdAt: "" }],
      "Qui domine ?",
      "français",
    );
    expect(p).toContain("<brief>");
    expect(p).toContain("<preuves>");
    expect(p).toContain("Q : Avant ?");
    expect(p).toMatch(/Question : Qui domine \?\n\nRéponds en français/);
  });
});

describe("progression lisible", async () => {
  const { researchProgress, snapshotProgress } = await import("@/lib/progress");
  it("recherche : étapes et sources d'après le journal", () => {
    const lines = ["[Newsa] Collecte…", "[Planner] Plan: …", "[HN] Searching for 'godot'", "[RedditSearch] global page 1 failed: HTTP 403"];
    const p = researchProgress(lines, "collecting");
    expect(p.steps.map((s) => s.state)).toEqual(["done", "active", "todo"]);
    expect(p.sources).toEqual([{ label: "Hacker News", state: "active" }, { label: "Reddit", state: "active" }]);
    const fin = researchProgress([...lines, "✓ Research complete (5.3s) - Reddit: 0 threads, HN: 1 story, Web: 0 results"], "synthesizing");
    expect(fin.steps.map((s) => s.state)).toEqual(["done", "done", "active"]);
    expect(fin.sources).toContainEqual({ label: "Hacker News", state: "done", count: 1 });
    expect(fin.sources).toContainEqual({ label: "Web", state: "done", count: 0 });
  });
  it("relevé : signaux terminés ou en échec", () => {
    const p = snapshotProgress(["[gtrends] 10 éléments", "[reddit] échec : HTTP 500", "[Tableau] Fusion de 120 éléments"], { gtrends: "Google Trends", reddit: "Reddit" });
    expect(p.sources).toEqual([{ label: "Google Trends", state: "done", count: 10 }, { label: "Reddit", state: "failed" }]);
    expect(p.steps.map((s) => s.state)).toEqual(["done", "active"]);
  });
});

describe("aides à la lecture", async () => {
  const { tableOfContents, readingMinutes, slugify } = await import("@/lib/reading");
  it("sommaire, ancres et temps de lecture", () => {
    const md = "# Titre\n\n## Points clés\n\ntexte\n\n## Ce que disent **les gens**\n";
    expect(tableOfContents(md)).toEqual([
      { id: "points-cles", label: "Points clés" },
      { id: "ce-que-disent-les-gens", label: "Ce que disent les gens" },
    ]);
    expect(slugify("À surveiller !")).toBe("a-surveiller");
    expect(readingMinutes("mot ".repeat(460))).toBe(2);
    expect(readingMinutes("court")).toBe(1);
  });
});

describe("registre de fiabilité", async () => {
  const { lookupReliability } = await import("@/lib/reliability");
  const reg = new Map([
    ["lemonde.fr", { nom: "Le Monde - Les Décodeurs", pays: "France", famille: "fact-checking" as const }],
    ["rfi.fr", { nom: "RFI", pays: "France", famille: "reference" as const }],
  ]);
  it("domaine ou domaine parent, jamais un faux suffixe", () => {
    expect(lookupReliability("https://www.lemonde.fr/politique/article.html", reg)?.nom).toBe("Le Monde - Les Décodeurs");
    expect(lookupReliability("https://www.rfi.fr/fr/france/x", reg)?.famille).toBe("reference");
    expect(lookupReliability("https://faux-lemonde.fr/x", reg)).toBeNull();
    expect(lookupReliability("https://reddit.com/r/france", reg)).toBeNull();
    expect(lookupReliability("pas une url", reg)).toBeNull();
  });
  it("le registre réel couvre les grandes rédactions de nos flux", () => {
    expect(lookupReliability("https://www.francetvinfo.fr/politique/x.html")).not.toBeNull();
    expect(lookupReliability("https://www.theguardian.com/world/x")?.famille).toBe("reference");
  });
});

describe("pour aller plus loin", async () => {
  const { splitFollowups } = await import("@/lib/reading");
  it("retire la section du texte et en extrait 3 recherches", () => {
    const md = "# Titre\n\nTexte.\n\n## À surveiller\n- un point\n\n## Pour aller plus loin\n- **Godot 4.6 sortie**\n- « Godot vs Unity 2027 »\n* GDScript performances\n- quatrième en trop\n";
    const { body, queries } = splitFollowups(md);
    expect(queries).toEqual(["Godot 4.6 sortie", "Godot vs Unity 2027", "GDScript performances"]);
    expect(body).toContain("## À surveiller");
    expect(body).not.toContain("Pour aller plus loin");
  });
  it("brief sans section : inchangé", () => {
    expect(splitFollowups("# A\n\ntexte")).toEqual({ body: "# A\n\ntexte", queries: [] });
  });
  it("le prompt de synthèse demande la section", async () => {
    const { buildSynthesisPrompt } = await import("@/lib/synth/prompt");
    const { parseResearchJson } = await import("@/lib/engine/schema");
    expect(buildSynthesisPrompt({ topic: "t", parsed: parseResearchJson(fixture("research.json")), language: "français" })).toContain("## Pour aller plus loin");
  });
});

describe("presse dans les briefs", async () => {
  const { buildSynthesisPrompt, pressBlock } = await import("@/lib/synth/prompt");
  const { parseResearchJson } = await import("@/lib/engine/schema");
  const hit = { title: "VIH : une piste de rémission", url: "https://news.google.com/rss/articles/x", source: "Le Monde", sourceUrl: "https://www.lemonde.fr", published: "2026-12-01T08:00:00Z", summary: null };
  it("bloc presse daté, avec registre d'après le site du média", () => {
    expect(pressBlock([hit])).toMatch(/^\[P1\] 1 déc\. 2026 · Le Monde \(registre\) — VIH : une piste de rémission\n {4}URL : https:\/\/news\.google\.com/);
  });
  it("le prompt ajoute la presse et la section dédiée seulement s'il y en a", () => {
    const parsed = parseResearchJson(fixture("research.json"));
    const withPress = buildSynthesisPrompt({ topic: "VIH", parsed, language: "français", press: [hit] });
    expect(withPress).toContain("<presse>");
    expect(withPress).toContain("## Dans la presse");
    const without = buildSynthesisPrompt({ topic: "VIH", parsed, language: "français" });
    expect(without).not.toContain("<presse>");
    expect(without).not.toContain("## Dans la presse");
  });
});

describe("aperçu « En bref »", async () => {
  const { leadOf } = await import("@/lib/reading");
  it("extrait le paragraphe sans son libellé", () => {
    expect(leadOf("**En bref** — La mort de Buffett domine.\n\n## Ce qui monte\n- x")).toBe("La mort de Buffett domine.");
    expect(leadOf("# Titre\n\nPas de bref.")).toBeNull();
  });
});

describe("avertissement Web couvert par la presse", async () => {
  const { sourceHealth, failureMatters } = await import("@/lib/engine/view");
  const { evidenceBlock } = await import("@/lib/synth/prompt");
  const { parseResearchJson, reportsOf } = await import("@/lib/engine/schema");
  const base = reportsOf(parseResearchJson(fixture("research.json")))[0]!.report;
  const report = { ...base, source_status: { ...base.source_status, grounding: "unreachable", reddit: "rate-limited" } };
  it("Web masqué seulement quand la presse a trouvé des articles", () => {
    expect(failureMatters("grounding", true)).toBe(false);
    expect(failureMatters("grounding", false)).toBe(true);
    expect(failureMatters("reddit", true)).toBe(true);
    expect(sourceHealth(report, { pressFound: true }).failing.map((f) => f.source)).toEqual(["reddit"]);
    expect(sourceHealth(report).failing.map((f) => f.source).sort()).toEqual(["grounding", "reddit"]);
  });
  it("même règle dans ce qui est dit à Claude", () => {
    expect(evidenceBlock(report, { pressFound: true })).not.toMatch(/Web \(unreachable\)/);
    expect(evidenceBlock(report, { pressFound: true })).toMatch(/Reddit \(rate-limited\)/);
    expect(evidenceBlock(report)).toMatch(/Web \(unreachable\)/);
  });
});
