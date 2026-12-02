import { describe, expect, it } from "vitest";
import {
  githubQuery,
  githubTrendingUrl,
  parseGithubTrending,
  productHuntUrl,
  huggingFaceQuery,
  lobstersQuery,
  parseGithubRepos,
  parseHuggingFace,
  parseLobstersStories,
  parseProductHuntApi,
  parseProductHuntFeed,
  radarFilters,
  steamRankItem,
  steamRanking,
  steamSearchItems,
  steamStoreItems,
} from "@/lib/radar";

describe("Radar", () => {
  it("ramène les filtres à des valeurs connues", () => {
    expect(radarFilters({})).toEqual({ period: "semaine", mode: "tendances", category: null, language: null, kind: "modeles", task: null, tag: null, steam: "grimpe" });
    expect(radarFilters({ periode: "mois", classement: "nouveaux", categorie: "games", langage: "rust", type: "spaces", tache: "text-to-image", tag: "ai", vue: "ventes" })).toEqual({
      period: "mois", mode: "nouveaux", category: "games", language: "Rust", kind: "spaces", task: "text-to-image", tag: "ai", steam: "ventes",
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
    expect(steamStoreItems([{ id: 3, name: "Bientôt", final_price: 0 }], true)[0]?.metric).toBe("");
  });
  it("GitHub Trending : étoiles gagnées sur la période, classées par gain", () => {
    const row = (name: string, total: string, gained: string) => `<article class="Box-row">
      <h2 class="h3 lh-condensed"><a data-x="1" href="/${name}" class="Link">${name}</a></h2>
      <p class="col-9 color-fg-muted my-1 tmp-pr-4">Un &amp; outil</p>
      <span itemprop="programmingLanguage">Python</span>
      <a href="/${name}/stargazers" class="Link"><svg></svg>
        ${total}</a>
      <a href="/${name}/forks" class="Link"><svg></svg> 1,550</a>
      <img src="https://avatars.githubusercontent.com/u/1?s=40&amp;v=4" class="avatar">
      <span class="d-inline-block float-sm-right"><svg></svg> ${gained} stars this week</span>
    </article>`;
    const items = parseGithubTrending(`<div>${row("a/petit", "9,439", "1,116")}${row("b/grand", "79,227", "4,939")}</div>`, "semaine");
    expect(items.map((i) => i.title)).toEqual(["b/grand", "a/petit"]);
    expect(items[0]?.metric).toMatch(/^\+4\s939 étoiles cette semaine$/);
    expect(items[0]?.extra[0]).toMatch(/^79\s227 étoiles au total$/);
    expect(items[0]).toMatchObject({ url: "https://github.com/b/grand", description: "Un & outil", chips: ["Python"], image: "https://avatars.githubusercontent.com/u/1?s=40&v=4" });
    expect(githubTrendingUrl({ period: "jour", language: "C++" })).toBe("https://github.com/trending/c%2B%2B?since=daily");
    expect(githubTrendingUrl({ period: "mois", language: null })).toBe("https://github.com/trending?since=monthly");
  });
  it("Product Hunt : flux par catégorie", () => {
    expect(productHuntUrl({ category: "games" })).toBe("https://www.producthunt.com/feed?category=games");
    expect(productHuntUrl({ category: null })).toBe("https://www.producthunt.com/feed");
  });
  it("Steam : recherche de la boutique, complétée par la vitrine", () => {
    const logo = (id: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/abc/capsule_sm_120.jpg?t=1`;
    const items = steamSearchItems(
      [{ name: "Jeu", logo: logo(2) }, { name: "Steam Machine", logo: logo(9) }, { name: "Autre", logo: logo(3) }, { name: "Jeu", logo: logo(2) }, { name: "Sans logo" }],
      [{ id: 2, name: "Jeu", final_price: 1999, currency: "EUR" }],
    );
    expect(items.map((i) => i.title)).toEqual(["Jeu", "Autre"]);
    expect(items[0]?.metric).toMatch(/19,99/);
    expect(items[1]).toMatchObject({ url: "https://store.steampowered.com/app/3/", metric: "", image: logo(3) });
  });
  it("Product Hunt (API) : votes, icône et sujets", () => {
    const [p] = parseProductHuntApi({
      data: { posts: { edges: [{ node: { name: "Ergo", tagline: "Modèle ouvert", url: "https://www.producthunt.com/products/ergo?utm=x", votesCount: 512, commentsCount: 3, thumbnail: { url: "https://ph-files.imgix.net/a.png" }, topics: { edges: [{ node: { name: "AI" } }] } } }, { node: { name: "" } }] } },
    });
    expect(p).toMatchObject({ title: "Ergo", url: "https://www.producthunt.com/products/ergo", metric: "512 votes", chips: ["AI"], image: "https://ph-files.imgix.net/a.png" });
  });
});
