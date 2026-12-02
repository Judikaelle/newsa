import { describe, expect, it } from "vitest";
import {
  githubQuery,
  huggingFaceQuery,
  lobstersQuery,
  parseGithubRepos,
  parseHuggingFace,
  parseLobstersStories,
  parseProductHuntFeed,
  radarFilters,
  steamRankItem,
  steamRanking,
  steamStoreItems,
} from "@/lib/radar";

describe("Radar", () => {
  it("ramène les filtres à des valeurs connues", () => {
    expect(radarFilters({})).toEqual({ period: "semaine", language: null, kind: "modeles", task: null, tag: null, steam: "grimpe" });
    expect(radarFilters({ periode: "mois", langage: "rust", type: "spaces", tache: "text-to-image", tag: "ai", vue: "ventes" })).toEqual({
      period: "mois", language: "Rust", kind: "spaces", task: "text-to-image", tag: "ai", steam: "ventes",
    });
    expect(radarFilters({ periode: "toString", langage: "cobol", tache: "constructor", tag: "../x", vue: "__proto__" })).toMatchObject({
      period: "semaine", language: null, task: null, tag: null, steam: "grimpe",
    });
  });
  it("construit les requêtes", () => {
    const q = decodeURIComponent(githubQuery({ period: "jour", language: "C++" }, new Date("2026-12-02T12:00:00Z")));
    expect(q).toContain('created:>2026-12-01 language:"C++"');
    expect(huggingFaceQuery({ kind: "modeles", task: "text-to-image" })).toContain("pipeline_tag=text-to-image");
    expect(huggingFaceQuery({ kind: "spaces", task: "text-to-image" })).toContain("/api/spaces?");
    expect(lobstersQuery({ tag: "ai" })).toBe("https://lobste.rs/t/ai.json");
  });
  it("met en forme GitHub, Hugging Face et Lobsters", () => {
    const [g] = parseGithubRepos({ items: [{ full_name: "a/b", html_url: "https://github.com/a/b", stargazers_count: 4780, forks_count: 1, language: "Rust", topics: ["gpu"] }] });
    expect(g).toMatchObject({ metric: expect.stringMatching(/^4\s780 étoiles$/), chips: ["Rust", "gpu"], extra: ["1 fork"] });
    const [m] = parseHuggingFace([{ id: "org/m", likes: 2, downloads: 3488, pipeline_tag: "text-to-image" }], "modeles");
    expect(m).toMatchObject({ url: "https://huggingface.co/org/m", chips: ["Génération d'images"] });
    expect(parseHuggingFace([{ id: "o/s", sdk: "gradio" }], "spaces")[0]?.url).toBe("https://huggingface.co/spaces/o/s");
    const [l] = parseLobstersStories([{ title: "T", url: "https://www.ex.org/p", comments_url: "https://lobste.rs/s/x", score: 3, comment_count: 2, tags: ["ai"] }]);
    expect(l).toMatchObject({ discussionUrl: "https://lobste.rs/s/x", extra: ["2 commentaires", "ex.org"] });
  });
  it("Product Hunt : sept derniers jours, plus récents d'abord", () => {
    const e = (t: string, d: string) => `<entry><published>${d}</published><link href="https://www.producthunt.com/products/${t}"/><title>${t}</title><author><name>Ana</name></author></entry>`;
    const items = parseProductHuntFeed(`<feed>${e("a", "2026-11-30T10:00:00Z")}${e("b", "2026-12-01T10:00:00Z")}${e("vieux", "2026-11-01T10:00:00Z")}</feed>`, new Date("2026-12-02T12:00:00Z"));
    expect(items.map((i) => i.title)).toEqual(["b", "a"]);
    expect(items[0]?.extra).toEqual(["par Ana"]);
  });
  it("Steam : qui grimpent, plus joués, vitrine", () => {
    const ranks = [
      { rank: 1, appid: 730, last_week_rank: 1, peak_in_game: 1_000_000 },
      { rank: 10, appid: 1, last_week_rank: 30 },
      { rank: 20, appid: 2, last_week_rank: 0 },
      { rank: 30, appid: 3, last_week_rank: 31 },
    ];
    expect(steamRanking(ranks, "grimpe").map((r) => r.appid)).toEqual([2, 1]);
    expect(steamRanking(ranks, "joues", 2).map((r) => r.appid)).toEqual([730, 1]);
    expect(steamRankItem(ranks[1]!, "Jeu").chips).toEqual(["10e", "+20 places"]);
    const store = steamStoreItems([
      { id: 1, name: "Steam Deck" },
      { id: 2, name: "Jeu", final_price: 1999, currency: "EUR", discount_percent: 20, linux_available: true },
      { id: 2, name: "Jeu" },
      { id: 3, name: "Libre", final_price: 0 },
    ]);
    expect(store.map((s) => s.title)).toEqual(["Jeu", "Libre"]);
    expect(store[0]?.metric).toMatch(/19,99/);
    expect(store[0]?.chips).toEqual(["−20 %", "Linux"]);
    expect(store[1]?.metric).toBe("Gratuit");
  });
});
