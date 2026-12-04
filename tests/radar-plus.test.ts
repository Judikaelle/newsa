import { describe, expect, it } from "vitest";
import { briefTopic } from "@/components/radar-list";
import { linuxBadge, paramSize, parseHuggingFace } from "@/lib/radar";
import { buildIndex, discussionsFor, linkKey } from "@/lib/radar-discussions";
import { nextSeen, starGrowth, withStarPoint } from "@/lib/radar-store";

describe("Radar : compatibilité Linux", () => {
  it("note ProtonDB ou Linux natif", () => {
    expect(linuxBadge(true, null)?.text).toBe("Linux natif");
    expect(linuxBadge(false, { tier: "platinum", total: 366 })).toMatchObject({ text: "Proton : Platine", tone: "ok" });
    expect(linuxBadge(false, { tier: "borked", trendingTier: "bronze", total: 313 })?.title).toContain("récemment : Bronze");
    expect(linuxBadge(false, { total: 0 })?.text).toBe("ProtonDB : pas de rapport");
  });
  it("taille et format GGUF", () => {
    expect(paramSize(26_388_646_440)).toBe("26B");
    expect(paramSize(3_336_106_240)).toBe("3,3B");
    expect(paramSize(1_105_550_933_760)).toBe("1,1T");
    expect(paramSize(350e6)).toBe("350M");
    expect(paramSize(null)).toBeNull();
    const [a, b] = parseHuggingFace(
      [
        { id: "o/gguf-27B", gguf: { total: 26_895_998_464 }, library_name: "llama.cpp", tags: ["gguf"] },
        { id: "o/plain", safetensors: { total: 8e9 }, library_name: "transformers" },
      ],
    );
    expect(a?.chips[0]).toBe("27B");
    expect(a?.badges?.[0]?.text).toBe("GGUF");
    expect(a?.model).toMatchObject({ params: 26_895_998_464 });
    expect(b?.chips[0]).toBe("8B");
    expect(b?.badges).toEqual([]);
  });
});

describe("Radar : nouveau depuis la dernière visite", () => {
  const t0 = new Date("2026-12-02T08:00:00Z");
  it("rien de nouveau à la première visite", () => {
    expect(nextSeen(null, ["a", "b"], t0).fresh.size).toBe(0);
  });
  it("compare à la visite précédente, et garde les marques pendant la visite", () => {
    const v1 = nextSeen(null, ["a", "b"], t0).state;
    const v2 = nextSeen(v1, ["a", "c"], new Date("2026-12-02T12:00:00Z"));
    expect([...v2.fresh]).toEqual(["c"]);
    // Rechargement 5 minutes plus tard : « c » reste nouveau.
    const v2b = nextSeen(v2.state, ["a", "c"], new Date("2026-12-02T12:05:00Z"));
    expect([...v2b.fresh]).toEqual(["c"]);
    // Visite suivante : « c » est connu.
    expect(nextSeen(v2b.state, ["a", "c", "d"], new Date("2026-12-03T09:00:00Z")).fresh).toEqual(new Set(["d"]));
  });
});

describe("Radar : favoris et étoiles", () => {
  it("un relevé toutes les 6 heures au plus", () => {
    const p1 = withStarPoint([], 100, new Date("2026-12-01T00:00:00Z"));
    const p2 = withStarPoint(p1, 120, new Date("2026-12-01T02:00:00Z"));
    expect(p2).toEqual([{ at: "2026-12-01T00:00:00.000Z", stars: 120 }]);
    expect(withStarPoint(p2, 150, new Date("2026-12-01T07:00:00Z"))).toHaveLength(2);
  });
  it("progression depuis l'ajout et sur 7 jours", () => {
    const pts = [
      { at: "2026-11-20T00:00:00Z", stars: 100 },
      { at: "2026-11-24T00:00:00Z", stars: 300 },
      { at: "2026-12-02T00:00:00Z", stars: 1000 },
    ];
    expect(starGrowth(pts, new Date("2026-12-02T01:00:00Z"))).toEqual({ sinceAdded: 900, week: 700 });
    expect(starGrowth(pts.slice(0, 1))).toEqual({ sinceAdded: null, week: null });
  });
});

describe("Radar : en discussion", () => {
  it("rapproche par le lien", () => {
    expect(linkKey("https://github.com/Owner/Repo/issues/12")).toBe("github.com/owner/repo");
    expect(linkKey("https://huggingface.co/Org/Model/tree/main")).toBe("huggingface.co/org/model");
    expect(linkKey("https://huggingface.co/spaces/o/demo")).toBe("huggingface.co/spaces/o/demo");
    expect(linkKey("https://store.steampowered.com/app/1030300/Hollow_Knight/")).toBe("steam/1030300");
    expect(linkKey("https://www.ex.org/post/?utm=1")).toBe("ex.org/post");
  });
  it("trouve les discussions d'un élément, pas lui-même", () => {
    const index = buildIndex(
      [{ objectID: "1", url: "https://github.com/a/b", points: 300, num_comments: 120 }],
      [{ url: "https://github.com/a/b/blob/main/README.md", comments_url: "https://lobste.rs/s/x", score: 40, comment_count: 12 }],
    );
    const found = discussionsFor(index, { url: "https://github.com/a/b", discussionUrl: null });
    expect(found.map((d) => d.site)).toEqual(["Hacker News", "Lobsters"]);
    expect(discussionsFor(index, { url: "https://github.com/a/b", discussionUrl: "https://lobste.rs/s/x" }).map((d) => d.site)).toEqual(["Hacker News"]);
    expect(discussionsFor(index, { url: "https://github.com/a/c", discussionUrl: null })).toEqual([]);
  });
  it("sujet du brief", () => {
    expect(briefTopic({ source: "github", title: "mvanhorn/last30days-skill" })).toBe("last30days skill");
    expect(briefTopic({ source: "steam", title: "Hollow Knight: Silksong" })).toBe("Hollow Knight: Silksong");
  });
});

describe("Radar : colonne du chiffre", () => {
  it("sépare le nombre de son unité", async () => {
    const { splitMetric } = await import("@/components/radar-list");
    expect(splitMetric("215 votes")).toEqual({ value: "215", unit: "votes" });
    expect(splitMetric("3 841 j'aime")).toEqual({ value: "3 841", unit: "j'aime" });
    expect(splitMetric("+1 234 étoiles cette semaine")).toEqual({ value: "+1 234", unit: "étoiles cette semaine" });
    expect(splitMetric("121,6 M téléchargements")).toEqual({ value: "121,6 M", unit: "téléchargements" });
    expect(splitMetric("Gratuit")).toEqual({ value: "Gratuit", unit: "" });
    expect(splitMetric("59,99 €")).toEqual({ value: "59,99 €", unit: "" });
  });
});
