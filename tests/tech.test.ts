import { describe, expect, it } from "vitest";
import { isSpecializedOnly } from "@/lib/signals";
import { parseDevto, parseGithub, parseHuggingFace, parseLobsters, parseProductHunt, steamRisers, steamTopSellers } from "@/lib/signals/tech";
import { itemWeight } from "@/lib/dashboard/fusion";
import { signalPills } from "@/lib/dashboard/labels";

describe("sources spécialisées", () => {
  it("GitHub : nom, description et étoiles", () => {
    const [r] = parseGithub({ items: [{ full_name: "a/b", html_url: "https://github.com/a/b", description: "Un outil", stargazers_count: 4775, language: "Rust" }] });
    expect(r).toMatchObject({ signal: "github", title: "a/b : Un outil", magnitude: 4775 });
    expect(r?.detail).toContain("Rust");
  });
  it("Hugging Face, Lobsters, dev.to", () => {
    expect(parseHuggingFace([{ id: "org/m", likes: 12, trendingScore: 900, pipeline_tag: "text-generation" }])[0]).toMatchObject({ url: "https://huggingface.co/org/m", magnitude: 12 });
    expect(parseLobsters([{ title: "T", url: "", comments_url: "https://lobste.rs/s/x", score: 60, tags: ["python"] }])[0]?.url).toBe("https://lobste.rs/s/x");
    const dev = parseDevto([
      { title: "A", url: "https://dev.to/a", public_reactions_count: 5 },
      { title: "B", url: "https://dev.to/b", public_reactions_count: 50 },
    ]);
    expect(dev.map((d) => d.title)).toEqual(["B", "A"]);
  });
  it("Product Hunt : seulement les lancements récents", () => {
    const entry = (t: string, d: string) =>
      `<entry><published>${d}</published><link rel="alternate" href="https://www.producthunt.com/products/${t}"/><title>${t}</title><content type="html">&lt;p&gt;Pitch ${t}&lt;/p&gt; Discussion | Link</content></entry>`;
    const xml = `<feed>${entry("neuf", "2026-12-01T10:00:00-08:00")}${entry("vieux", "2026-11-01T10:00:00-08:00")}</feed>`;
    const items = parseProductHunt(xml, new Date("2026-12-02T12:00:00Z"));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "neuf : Pitch neuf", url: "https://www.producthunt.com/products/neuf" });
  });
  it("Steam : jeux qui grimpent, ventes sans matériel ni doublons", () => {
    const risers = steamRisers([
      { rank: 1, appid: 730, last_week_rank: 1 },
      { rank: 70, appid: 1, last_week_rank: 105 },
      { rank: 12, appid: 2, last_week_rank: 18 },
      { rank: 40, appid: 3, last_week_rank: 0 },
    ]);
    expect(risers.map((r) => r.appid)).toEqual([3, 1, 2]);
    const sellers = steamTopSellers({
      top_sellers: { items: [{ id: 1, name: "Jeu IV Commander Edition" }, { id: 2, name: "Jeu IV" }, { id: 3, name: "Steam Deck" }, { id: 4, name: "Autre" }] },
    });
    expect(sellers.map((s) => s.name)).toEqual(["Jeu IV Commander Edition", "Autre"]);
  });
  it("un sujet seulement spécialisé reste hors de « Tout »", () => {
    expect(isSpecializedOnly(["github", "steam"])).toBe(true);
    expect(isSpecializedOnly(["github", "presse"])).toBe(false);
    expect(isSpecializedOnly([])).toBe(false);
  });
  it("poids modérés et pastilles lisibles", () => {
    expect(itemWeight({ signal: "github", magnitude: 5000 })).toBeLessThan(itemWeight({ signal: "presse", magnitude: 3 }));
    const pills = signalPills([{ signal: "steam", title: "X", url: null, detail: "", magnitude: 86_000 }]);
    expect(pills[0]?.text).toContain("joueurs Steam");
  });
});
