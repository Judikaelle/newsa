import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db";
import { applyFusion, fuseByWords, itemWeight, referenceItems, topicScore, type FusionItem } from "@/lib/dashboard/fusion";
import { isDue } from "@/lib/dashboard/scheduler";
import { createDashboardStore, momentumOf } from "@/lib/dashboard/store";
import { parseGoogleNews, parseGoogleTrends, parseTraffic, risingWikiPages } from "@/lib/signals";

const item = (signal: FusionItem["signal"], title: string, magnitude: number, context: string[] = []): FusionItem => ({
  signal,
  title,
  url: `https://ex.org/${encodeURIComponent(title)}`,
  magnitude,
  detail: `${magnitude}`,
  context,
});

describe("lecteurs de signaux", () => {
  it("Google Trends : requête, trafic, articles liés", () => {
    const xml = `<rss><channel><item><title>barrage du salagou</title><ht:approx_traffic>2 000+</ht:approx_traffic>
      <ht:news_item><ht:news_item_title>Rupture du barrage du Salagou</ht:news_item_title><ht:news_item_url>https://midilibre.fr/a</ht:news_item_url></ht:news_item>
      </item></channel></rss>`;
    expect(parseTraffic("50 000+")).toBe(50000);
    const [g, ...rest] = parseGoogleTrends(xml);
    expect(rest).toHaveLength(0);
    expect(g).toMatchObject({ signal: "gtrends", title: "barrage du salagou", url: "https://midilibre.fr/a", magnitude: 2000, context: ["Rupture du barrage du Salagou"] });
    expect(g?.detail).toMatch(/^2\s000\+ recherches$/);
  });
  it("Google News : titre sans la source, articles liés comptés", () => {
    const xml = `<rss><channel><item><title>Sarkozy condamné en appel - Le Monde</title><link>https://news.google.com/x</link>
      <description>&lt;ol&gt;&lt;li&gt;&lt;a href="u"&gt;A&lt;/a&gt;&lt;/li&gt;&lt;li&gt;&lt;a href="v"&gt;B&lt;/a&gt;&lt;/li&gt;&lt;/ol&gt;</description>
      <source url="https://lemonde.fr">Le Monde</source></item></channel></rss>`;
    const [n] = parseGoogleNews(xml);
    expect(n).toMatchObject({ title: "Sarkozy condamné en appel", magnitude: 2, context: ["B"] });
  });
  it("Wikipédia : ne garde que les pages qui montent, sans les pages spéciales", () => {
    const today = [
      { article: "Wikipédia:Accueil_principal", views: 500000 },
      { article: "Élections_espagnoles", views: 40000 },
      { article: "France", views: 20000 },
      { article: "Nouveauté", views: 15000 },
    ];
    const before = [
      { article: "Élections_espagnoles", views: 2000 },
      { article: "France", views: 18000 },
      { article: "Autre", views: 1000 },
    ];
    expect(risingWikiPages("fr", today, before).map((i) => i.title)).toEqual(["Élections espagnoles", "Nouveauté"]);
  });
});

describe("score", () => {
  it("plusieurs signaux concordants pèsent plus qu'un seul fort", () => {
    const solo = topicScore([item("gtrends", "q", 50000)]);
    const multi = topicScore([item("presse", "p", 3), item("gtrends", "q", 2000), item("wiki", "w", 20000)]);
    expect(multi).toBeGreaterThan(solo * 2);
  });
  it("le poids croît avec la grandeur", () => {
    expect(itemWeight({ signal: "presse", magnitude: 5 })).toBeGreaterThan(itemWeight({ signal: "presse", magnitude: 2 }));
    expect(itemWeight({ signal: "gtrends", magnitude: 50000 })).toBeGreaterThan(itemWeight({ signal: "gtrends", magnitude: 200 }));
  });
});

describe("fusion", () => {
  const items = [
    item("presse", "Sarkozy condamné en appel", 5, ["Nicolas Sarkozy condamné en appel dans l'affaire libyenne"]),
    item("gtrends", "sarkozy", 20000),
    item("wiki", "Nicolas Sarkozy", 26000),
    item("presse", "Tempête Ciarán", 3),
    item("bluesky", "Michael Caine's Brexit vote", 175),
  ];
  const themes = { tout: "Tout", politique: "Politique" };

  it("réponse de Claude : refs, clés reprises, thèmes contrôlés", () => {
    const refs = referenceItems(items);
    expect([...refs.keys()]).toEqual(["P1", "G1", "W1", "P2", "B1"]);
    const topics = applyFusion(
      {
        sujets: [
          { cle: "abc", nom: "Sarkozy condamné en appel", resume: "…", theme: "politique", refs: ["P1", "G1", "W1", "ZZ9"] },
          { cle: "inconnue", nom: "Tempête", resume: "", theme: "météo", refs: ["P2", "P1"] },
          { cle: null, nom: "Vide", refs: [] },
        ],
      },
      refs,
      [{ key: "abc", name: "Sarkozy en appel" }],
      themes,
    );
    expect(topics.map((t) => [t.key === "abc", t.name, t.theme, t.evidence.length])).toEqual([
      [true, "Sarkozy condamné en appel", "politique", 3],
      [false, "Tempête", null, 1], // P1 déjà pris, thème inconnu écarté
    ]);
  });

  it("repli par mots communs : rattache recherches et Wikipédia à la presse, reprend les clés", () => {
    const topics = fuseByWords(items, [{ key: "k1", name: "Sarkozy condamné en appel libyenne" }]);
    const sarko = topics.find((t) => t.name.startsWith("Sarkozy"))!;
    expect(sarko.key).toBe("k1");
    expect(sarko.evidence.map((e) => e.signal).sort()).toEqual(["gtrends", "presse", "wiki"]);
    expect(topics.some((t) => t.name.startsWith("Michael Caine"))).toBe(true); // Bluesky seul devient un sujet
  });
});

describe("dynamique et planification", () => {
  it("nouveau, hausse, baisse, installé", () => {
    expect(momentumOf([], 50)).toBe("nouveau");
    expect(momentumOf([null, null], 50)).toBe("nouveau");
    expect(momentumOf([20], 50)).toBe("hausse");
    expect(momentumOf([80], 40)).toBe("baisse");
    expect(momentumOf([80, null], 40)).toBe("retour"); // absent au relevé précédent, vu avant
    expect(momentumOf([null, 30, null], 60)).toBe("retour");
    expect(momentumOf([50], 52)).toBe("stable");
    expect(momentumOf([48, 50, 51], 52)).toBe("installe");
  });
  it("relevé dû selon l'intervalle", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    expect(isDue(null, 3, now)).toBe(true);
    expect(isDue("2026-12-01T10:00:00Z", 3, now)).toBe(false);
    expect(isDue("2026-12-01T08:59:00Z", 3, now)).toBe(true);
    expect(isDue(null, 0, now)).toBe(false);
  });
});

describe("stockage du tableau", () => {
  it("relevés, scores par clé, sujets précédents, purge", () => {
    const store = createDashboardStore(openDatabase(":memory:"));
    const t0 = new Date("2026-11-30T09:00:00Z");
    const s1 = store.create("france", t0);
    store.finish(s1.id, [{ key: "k1", name: "Sarkozy", summary: "", theme: "politique", score: 40, evidence: [] }], [{ signal: "presse", ok: true, count: 1 }], "claude", t0);
    const t1 = new Date("2026-11-30T12:00:00Z");
    const s2 = store.create("france", t1);
    store.finish(
      s2.id,
      [
        { key: "k1", name: "Sarkozy condamné", summary: "", theme: "politique", score: 60, evidence: [] },
        { key: "k2", name: "Tempête", summary: "", theme: null, score: 30, evidence: [] },
      ],
      [],
      "claude",
      t1,
    );
    expect(store.recentDone("france").map((s) => s.id)).toEqual([s2.id, s1.id]);
    expect(store.scores([s1.id, s2.id]).get("k1")).toEqual(new Map([[s1.id, 40], [s2.id, 60]]));
    expect(store.previousTopics("france", 48, 60, t1).map((p) => p.key).sort()).toEqual(["k1", "k2"]);
    expect(store.firstSeen(["k1"]).get("k1")).toBe(t0.toISOString());
    expect(store.prune(14, new Date("2026-12-20T00:00:00Z"))).toBe(2);
    expect(store.topicsOf(s2.id)).toHaveLength(0);
  });
  it("relevés interrompus marqués en échec", () => {
    const store = createDashboardStore(openDatabase(":memory:"));
    const s = store.create("monde");
    expect(store.failInterrupted()).toBe(1);
    expect(store.get(s.id)?.status).toBe("failed");
  });
});

describe("Reddit en direct", async () => {
  const { hotPostsToItems } = await import("@/lib/signals/reddit");
  it("classe par vitesse, écarte épinglés, vieux et confidentiels", () => {
    const now = Date.UTC(2026, 11, 1, 12) ;
    const h = (n: number) => now / 1000 - n * 3600;
    const items = hotPostsToItems(
      [
        { title: "Lent", score: 900, num_comments: 10, created_utc: h(30), permalink: "/r/france/a", subreddit: "france" },
        { title: "Rapide", score: 400, num_comments: 80, created_utc: h(2), permalink: "/r/france/b", subreddit: "france" },
        { title: "Épinglé", score: 5000, created_utc: h(1), permalink: "/r/france/c", stickied: true },
        { title: "Trop vieux", score: 9000, created_utc: h(50), permalink: "/r/france/d" },
        { title: "Confidentiel", score: 5, created_utc: h(1), permalink: "/r/france/e" },
      ],
      now,
    );
    expect(items.map((i) => i.title)).toEqual(["Rapide", "Lent"]);
    expect(items[0]).toMatchObject({ signal: "reddit", url: "https://www.reddit.com/r/france/b", magnitude: 400 });
  });
});

describe("veille ↔ tendances", async () => {
  const { matchesWatch } = await import("@/lib/dashboard/watches");
  const topic = {
    name: "Sarkozy condamné en appel",
    summary: "L'ancien président écope de cinq ans",
    evidence: [{ signal: "presse" as const, title: "Financement libyen", url: null, detail: "", magnitude: 5, links: [{ title: "Procès libyen : la décision", url: "u", source: "Le Monde" }] }],
  };
  it("tous les mots significatifs de la veille doivent apparaître", () => {
    expect(matchesWatch("Nicolas Sarkozy", topic)).toBe(false); // « nicolas » absent
    expect(matchesWatch("Sarkozy libyen", topic)).toBe(true);
    expect(matchesWatch("sarkozy", topic)).toBe(true);
  });
  it("veille courte (sigle) : mot entier seulement", () => {
    expect(matchesWatch("IA", { name: "L'IA générative au Sénat", summary: "", evidence: [] })).toBe(true);
    expect(matchesWatch("IA", { name: "Libye et Italie", summary: "", evidence: [] })).toBe(false);
  });
});

describe("libellés du tableau", async () => {
  const { signalPills, intensity } = await import("@/lib/dashboard/labels");
  it("une pastille par signal, en clair", () => {
    const ev = (signal: "presse" | "wiki" | "reddit", magnitude: number, detail = "") => ({ signal, title: "t", url: null, detail, magnitude });
    const pills = signalPills([ev("presse", 4.6, "5 rédactions, dont 1 reprise de dépêche"), ev("wiki", 40000), ev("wiki", 12000), ev("reddit", 14023)]);
    expect(pills.map((p) => p.text)).toEqual(["5 rédactions", expect.stringMatching(/^40\s?k vues Wikipédia$/), expect.stringMatching(/^14\s?k votes Reddit$/)]);
    expect(pills[1]?.tooltip.split("\n")).toHaveLength(2);
  });
  it("intensité de 1 à 5", () => {
    expect([10, 45, 80, 120, 220].map(intensity)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("nouveau pour toi", async () => {
  const { createDashboardStore } = await import("@/lib/dashboard/store");
  it("compare au dernier relevé vu, rien au premier passage", () => {
    const store = createDashboardStore(openDatabase(":memory:"));
    const topic = (key: string) => ({ key, name: key, summary: "", theme: null, score: 50, evidence: [] });
    const a = store.create("france", new Date("2026-12-01T08:00:00Z"));
    store.finish(a.id, [topic("k1"), topic("k2")], [], "claude");
    const b = store.create("france", new Date("2026-12-01T12:00:00Z"));
    store.finish(b.id, [topic("k1"), topic("k3")], [], "claude");
    const seenKeys = new Set(store.topicsOf(a.id).map((t) => t.key));
    expect(store.topicsOf(b.id).filter((t) => !seenKeys.has(t.key)).map((t) => t.key)).toEqual(["k3"]);
  });
});

describe("brief des tendances", async () => {
  const { buildSummaryPrompt } = await import("@/lib/dashboard/summary");
  it("tendances, dynamique, liens et sujets qui retombent", () => {
    const p = buildSummaryPrompt({
      zoneLabel: "France",
      at: "2 décembre, 09:00",
      topics: [
        {
          name: "Sarkozy condamné",
          summary: "Cinq ans.",
          momentum: "hausse",
          evidence: [{ signal: "presse", title: "t", url: null, detail: "5 rédactions", magnitude: 5, links: [{ title: "Article", url: "https://www.lemonde.fr/a", source: "Le Monde" }] }],
        },
      ],
      dropped: [{ name: "Tempête Ciarán" }],
      language: "français",
    });
    expect(p).toContain("1. Sarkozy condamné — En hausse");
    expect(p).toContain("Lien : Article — Le Monde (registre) — https://www.lemonde.fr/a");
    expect(p).toContain("absents de celui-ci : Tempête Ciarán");
    expect(p).toContain("## Ce qui retombe");
  });
});

describe("courbe d'attention", async () => {
  const { parseDailyViews, attentionTrend } = await import("@/lib/signals/attention");
  it("vues quotidiennes et tendance de la dernière semaine", () => {
    const days = parseDailyViews({ items: [{ timestamp: "2026120100", views: 10 }, { timestamp: "2026120200", views: 30 }, { foo: 1 }] });
    expect(days).toEqual([{ date: "2026-12-01", views: 10 }, { date: "2026-12-02", views: 30 }]);
    const flat = Array.from({ length: 30 }, () => ({ views: 100 }));
    expect(attentionTrend(flat).label).toBe("intérêt stable");
    expect(attentionTrend([...flat.slice(0, 23), ...Array.from({ length: 7 }, () => ({ views: 500 }))]).label).toBe("intérêt ×5 cette semaine");
    expect(attentionTrend([...Array.from({ length: 23 }, () => ({ views: 0 })), { views: 40 }]).label).toBe("intérêt tout neuf");
  });
});

describe("point du matin", async () => {
  const { morningSteps } = await import("@/lib/dashboard/morning");
  it("un relevé puis un brief par zone, dans l'ordre", () => {
    expect(morningSteps([["france", "France"], ["monde", "Monde"]]).map((s) => s.label)).toEqual(["Relevé France", "Brief France", "Relevé Monde", "Brief Monde"]);
  });
});

describe("cycle de vie", async () => {
  const { lifecycle } = await import("@/lib/dashboard/lifecycle");
  it("actif, ou terminé depuis N relevés", () => {
    const t = (topic: boolean, at = "2026-12-01T08:00:00Z") => ({ at, topic: topic ? {} : null });
    expect(lifecycle([t(true), t(true)])).toEqual({ ended: false, label: "Actif" });
    const ended = lifecycle([t(true, "2026-12-01T08:00:00Z"), t(false), t(false)], new Date("2026-12-02T08:00:00Z"));
    expect(ended.ended).toBe(true);
    expect(ended.label).toMatch(/^Terminé : absent des 2 derniers relevés \(dernière apparition hier\)$/);
  });
});

describe("fiche de sujet", async () => {
  const { buildSheetPrompt } = await import("@/lib/dashboard/sheet");
  it("plan fixe, éléments et liens avec registre", () => {
    const p = buildSheetPrompt({
      topic: { name: "Sarkozy condamné", summary: "Cinq ans.", evidence: [{ signal: "presse", title: "t", url: null, detail: "5 rédactions", magnitude: 5, links: [{ title: "Le verdict", url: "https://www.lemonde.fr/x", source: "Le Monde", video: true }] }] },
      appearances: [{ createdAt: "2026-12-01T08:00:00Z", rank: 3 }],
      zoneLabel: "France",
      language: "français",
    });
    for (const s of ["## En bref", "## Chronologie", "## Acteurs et positions", "## Points de vue opposés", "## Enjeux et suite"]) expect(p).toContain(s);
    expect(p).toMatch(/Le verdict — Le Monde \(registre : .*\) \[vidéo\] — https:\/\/www\.lemonde\.fr\/x/);
    expect(p).toContain("(rang 3)");
  });
});

describe("surlignage et masquage", async () => {
  const { highlightPattern } = await import("@/lib/highlight");
  const { isMuted } = await import("@/lib/dashboard/view");
  it("mots entiers, sans casse, les plus longs d'abord", () => {
    const re = highlightPattern(["IA", "Nvidia", "Assemblée nationale"])!;
    expect("L'IA et NVIDIA à l'Assemblée nationale, pas Libia".match(re)).toEqual(["IA", "NVIDIA", "Assemblée nationale"]);
    expect(highlightPattern([" ", "x"])).toBeNull();
  });
  it("sujet masqué par sa clé ou par un mot", () => {
    const t = { key: "k1", name: "Grand Prix de F1 à Abou Dhabi", summary: "", evidence: [] };
    const mute = (kind: "sujet" | "mot", value: string) => ({ id: "x", kind, value, label: value, until: null, createdAt: "" });
    expect(isMuted(t, [mute("sujet", "k1")])).toBe(true);
    expect(isMuted(t, [mute("mot", "F1")])).toBe(true);
    expect(isMuted(t, [mute("mot", "F2")])).toBe(false);
    expect(isMuted(t, [])).toBe(false);
  });
});

describe("propagation", async () => {
  const { propagationOf, sameStory } = await import("@/lib/dashboard/propagation");
  it("des réseaux vers la presse, signaux gagnés dans l'ordre", () => {
    const p = propagationOf([
      { at: "t1", signals: ["reddit", "wiki"] },
      { at: "t2", signals: ["reddit", "presse"] },
      { at: "t3", signals: ["presse", "gnews", "bluesky"] },
    ]);
    expect(p.path).toBe("reseaux-presse");
    expect(p.gained).toBe(3);
    expect(p.entries.map((e) => `${e.signal}@${e.at}`)).toEqual(["reddit@t1", "wiki@t1", "presse@t2", "gnews@t3", "bluesky@t3"]);
  });
  it("de la presse vers les réseaux ; rien de net sinon", () => {
    expect(propagationOf([{ at: "a", signals: ["presse"] }, { at: "b", signals: ["presse", "reddit"] }]).path).toBe("presse-reseaux");
    expect(propagationOf([{ at: "a", signals: ["presse", "reddit"] }, { at: "b", signals: ["presse"] }]).path).toBeNull();
    expect(propagationOf([{ at: "a", signals: ["reddit"] }]).path).toBeNull(); // un seul relevé : pas de chemin
  });
  it("même histoire dans une autre zone : lien commun ou deux mots communs", () => {
    const ev = (url: string) => [{ signal: "presse" as const, title: "t", url, detail: "", magnitude: 1 }];
    expect(sameStory({ name: "Warren Buffett meurt à 96 ans", evidence: [] }, { name: "Mort de Warren Buffett", evidence: [] })).toBe(true);
    expect(sameStory({ name: "Sujet A", evidence: ev("https://x.org/a?utm=1") }, { name: "Autre", evidence: ev("https://x.org/a") })).toBe(true);
    expect(sameStory({ name: "Grève SNCF", evidence: [] }, { name: "Grève des dockers", evidence: [] })).toBe(false);
  });
});
