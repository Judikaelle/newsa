import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { nominateArgs, scopeArgs } from "@/lib/engine/runner";
import { parseFeed } from "@/lib/presse/rss";
import { groupByWords, rankGroups } from "@/lib/presse/regroupement";
import type { PressArticle } from "@/lib/presse/releve";
import { loadTrendsConfig, selectionFor } from "@/lib/trends/config";
import { parseTrendsJson, runTitle, trendsLabel } from "@/lib/trends/report";

const fixture = (n: string) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("lecteur RSS", () => {
  it("lit RSS 2.0 avec CDATA, entités et catégories", () => {
    const xml = `<rss><channel><item>
      <title><![CDATA[Budget : l&#8217;Assemblée vote &laquo; enfin &raquo;]]></title>
      <link>https://ex.fr/a</link><pubDate>Tue, 01 Dec 2026 08:00:00 +0100</pubDate>
      <description>&lt;p&gt;Le texte passe.&lt;/p&gt;</description><category>Politique</category>
    </item><item><title>Sans lien</title></item></channel></rss>`;
    const [e, ...rest] = parseFeed(xml);
    expect(rest).toHaveLength(0);
    expect(e?.title).toBe("Budget : l’Assemblée vote « enfin »");
    expect(e?.summary).toBe("Le texte passe.");
    expect(e?.categories).toEqual(["Politique"]);
    expect(e?.published?.toISOString()).toBe("2026-12-01T07:00:00.000Z");
  });
  it("lit Atom (lien en attribut)", () => {
    const xml = `<feed><entry><title>Atom</title><link rel="alternate" href="https://ex.org/b"/><updated>2026-12-01T10:00:00Z</updated></entry></feed>`;
    expect(parseFeed(xml)[0]).toMatchObject({ title: "Atom", url: "https://ex.org/b" });
  });
});

const art = (title: string, source: string, h = 1): PressArticle => ({
  title,
  url: `https://ex.fr/${encodeURIComponent(title)}/${source}`,
  source,
  published: new Date(Date.UTC(2026, 11, 1, 12 - h)).toISOString(),
  summary: null,
});

describe("regroupement de la presse", () => {
  const articles = [
    art("Réforme des retraites : le Sénat adopte le texte", "Le Monde"),
    art("Retraites : le Sénat adopte la réforme", "France Info", 2),
    art("La réforme des retraites votée au Sénat", "Libération", 3),
    art("Tempête Ciarán : des milliers de foyers sans électricité", "Le Figaro"),
    art("Tempête Ciarán : 200 000 foyers privés d'électricité", "20 Minutes", 4),
    art("Un article isolé sur la météo", "Ouest-France"),
  ];
  it("regroupe par mots communs sans IA", () => {
    const groups = groupByWords(articles);
    expect(groups.map((g) => g.indices.length).sort()).toEqual([2, 3]);
  });
  it("classe par nombre de rédactions et écarte les sujets d'une seule source", () => {
    const topics = rankGroups(articles, [
      { name: "Tempête Ciarán", why: "", indices: [3, 4] },
      { name: "Retraites au Sénat", why: "Le Sénat vote.", indices: [0, 1, 2] },
      { name: "Isolé", why: "", indices: [5] },
      { name: "Doublon", why: "", indices: [0, 99, -1] }, // indices déjà pris ou invalides
    ]);
    expect(topics.map((t) => [t.rank, t.name, t.outlets.length])).toEqual([
      [1, "Retraites au Sénat", 3],
      [2, "Tempête Ciarán", 2],
    ]);
    expect(topics[0]?.articles[0]?.source).toBe("Le Monde"); // le plus récent d'abord
  });
});

describe("périmètre des communautés", () => {
  it("subreddits et sources, noms invalides écartés", () => {
    expect(scopeArgs({ subreddits: ["france", "r/AskFrance", "bad name;rm"], hackernews: true })).toEqual([
      "--subreddits=france,AskFrance",
      "--search=reddit,hackernews",
    ]);
    expect(scopeArgs({ subreddits: [], hackernews: false })).toBeNull();
  });
  it("étape 1 du protocole jugé", () => {
    const a = nominateArgs("", { shallow: true }, false, { subreddits: ["france"], hackernews: false }, "/tmp/x");
    expect(a).toEqual(["--discover", "--nominate-only", "--no-browser-cookies", "--save-dir=/tmp/x", "--discover-shallow", "--subreddits=france", "--search=reddit"]);
  });
});

describe("configuration des tendances", () => {
  const cfg = loadTrendsConfig("config/tendances.json");
  it("chaque zone × thème a des sources", () => {
    for (const zone of Object.keys(cfg.zones)) {
      for (const theme of Object.keys(cfg.themes)) {
        const sel = selectionFor(cfg, zone, theme);
        expect(sel.feeds.length + sel.subreddits.length, `${zone}/${theme}`).toBeGreaterThan(0);
      }
    }
  });
  it("France · Politique : presse française et r/france, sans Hacker News", () => {
    const sel = selectionFor(cfg, "france", "politique");
    expect(sel.feeds.map((f) => f.nom)).toContain("Le Monde Politique");
    expect(sel.subreddits).toContain("france");
    expect(sel.hackernews).toBe(false);
  });
});

describe("rapport de tendances", () => {
  it("relit un ancien run (JSON du moteur seul)", () => {
    const t = parseTrendsJson(fixture("discovery.json"));
    expect(t.presse).toBeNull();
    expect(t.communaute?.ok && t.communaute.report.results.length).toBeGreaterThan(0);
  });
  it("libellés", () => {
    expect(trendsLabel({ zone: "france", theme: "politique" }, "")).toBe("Tendances : France · Politique");
    expect(trendsLabel({}, "")).toBe("Tendances : Monde");
    expect(runTitle({ kind: "discover", topic: "IA", options: { shallow: true, zone: "france", theme: "tout" } })).toBe("Tendances : France · « IA »");
    expect(runTitle({ kind: "research", topic: "Godot", options: {} })).toBe("Godot");
  });
});

describe("noms de médias", async () => {
  const { mediaName } = await import("@/lib/presse/releve");
  it("champ media de la configuration, sinon le nom du flux", () => {
    expect(mediaName({ nom: "Le Monde Pixels", media: "Le Monde" })).toBe("Le Monde");
    expect(mediaName({ nom: "Jeune Afrique" })).toBe("Jeune Afrique");
  });
  it("les rubriques d'un même journal portent le même média", () => {
    const cfg = loadTrendsConfig("config/tendances.json");
    const media = (nom: string) => mediaName(cfg.presse.find((f) => f.nom === nom)!);
    expect(media("France Info Politique")).toBe("France Info");
    expect(media("Le Monde Pixels")).toBe("Le Monde");
    expect(media("France 24 France")).toBe("France 24");
    expect(media("Courrier International")).toBe("Courrier International");
  });
  it("aucun flux configuré ne se réduit à un nom vide ou ambigu", () => {
    const cfg = loadTrendsConfig("config/tendances.json");
    for (const f of cfg.presse) expect(mediaName(f).length, f.nom).toBeGreaterThan(1);
  });
});

describe("illustrations des flux", () => {
  it("enclosure, media:content, sinon première image du texte", () => {
    const rss = (inner: string) => `<rss><item><title>T</title><link>https://ex.fr/a</link>${inner}</item></rss>`;
    expect(parseFeed(rss(`<enclosure url="https://ex.fr/i.jpg" type="image/jpeg"/>`))[0]?.image).toBe("https://ex.fr/i.jpg");
    expect(parseFeed(rss(`<media:content url="https://ex.fr/m.webp" medium="image"/>`))[0]?.image).toBe("https://ex.fr/m.webp");
    expect(parseFeed(rss(`<description>&lt;img src="https://ex.fr/d.png"&gt; texte</description>`))[0]?.image).toBe("https://ex.fr/d.png");
    expect(parseFeed(rss(`<enclosure url="https://ex.fr/a.mp3" type="audio/mpeg"/>`))[0]?.image).toBeNull();
  });
});

describe("communautés en lecture directe", async () => {
  const { communityReport, buildCommunityPrompt } = await import("@/lib/trends/community");
  const { validateDiscovery } = await import("@/lib/engine/schema");
  const post = { signal: "reddit" as const, title: "Ménard condamné", url: "https://www.reddit.com/r/france/x", magnitude: 774, detail: "774 votes (r/france)", context: [] };
  it("rapport conforme au contrat de découverte", () => {
    const r = validateDiscovery(
      communityReport([{ post, name: "Robert Ménard condamné", why: "Refus de mariage." }], [{ signal: "reddit", ok: true, items: [post] }, { signal: "hackernews", ok: false, items: [], error: "x" }], ""),
    );
    expect(r.results[0]).toMatchObject({ rank: 1, topic: "Robert Ménard condamné", velocity_score: 774, sources: ["reddit"], evidence_urls: [post.url] });
    expect(r.source_status).toEqual({ reddit: "ok", hackernews: "error" });
    expect((r.feeds as { mode: string }).mode).toBe("direct");
  });
  it("le prompt porte le thème et numérote les posts", () => {
    const p = buildCommunityPrompt([post], { zoneLabel: "France", themeLabel: "Politique" }, "français");
    expect(p).toContain("p0 | Ménard condamné | 774 votes (r/france)");
    expect(p).toContain("thème « Politique »");
  });
});

describe("flux YouTube", () => {
  it("titre, lien, date et vignette d'une vidéo", () => {
    const entry = fs.readFileSync(new URL("./fixtures/youtube-entry.xml", import.meta.url), "utf8");
    const [v] = parseFeed(`<feed>${entry}</feed>`);
    expect(v?.url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
    expect(v?.title.length).toBeGreaterThan(5);
    expect(v?.published).toBeInstanceOf(Date);
    expect(v?.image).toMatch(/^https:\/\/i\d?\.ytimg\.com\//);
  });
});

describe("recherche presse", async () => {
  const { parseNewsSearch, articleMatches } = await import("@/lib/presse/search");
  it("Google News : titre sans la source, site du média, date", () => {
    const xml = `<rss><channel><item><title>VIH : l'Institut Pasteur dévoile une piste - Le HuffPost</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Tue, 01 Dec 2026 08:23:15 GMT</pubDate><source url="https://www.huffingtonpost.fr">Le HuffPost</source></item></channel></rss>`;
    expect(parseNewsSearch(xml)).toEqual([
      { title: "VIH : l'Institut Pasteur dévoile une piste", url: "https://news.google.com/rss/articles/abc", source: "Le HuffPost", sourceUrl: "https://www.huffingtonpost.fr", published: "2026-12-01T08:23:15.000Z", summary: null },
    ]);
  });
  it("un article des flux correspond si tous les mots du sujet y sont", () => {
    expect(articleMatches("VIH guérison", { title: "Une piste de guérison du VIH à Pasteur", summary: null })).toBe(true);
    expect(articleMatches("VIH guérison", { title: "Journée mondiale du VIH", summary: null })).toBe(false);
    expect(articleMatches("IA", { title: "L'IA au Sénat", summary: null })).toBe(true);
    expect(articleMatches("IA", { title: "Crise en Libia", summary: null })).toBe(false);
  });
});

describe("onglet Actu", async () => {
  const { googleNewsSection, buildActu } = await import("@/lib/presse/actu");
  it("rubrique Google News par zone et thème", () => {
    expect(googleNewsSection("france", "sante")).toBe("https://news.google.com/rss/headlines/section/topic/HEALTH?hl=fr&gl=FR&ceid=FR:fr");
    expect(googleNewsSection("monde", "politique")).toContain("/topic/WORLD?hl=en-US");
    expect(googleNewsSection("france", "tout")).toBe("https://news.google.com/rss?hl=fr&gl=FR&ceid=FR:fr");
    expect(googleNewsSection("france", "jeux")).toBeNull();
  });
  it("histoires de plusieurs rédactions, puis fil chronologique", () => {
    const a = (title: string, source: string, h: number) => ({ title, url: `https://ex.fr/${source}/${h}`, source, sourceUrl: null, published: new Date(Date.UTC(2026, 11, 2, h)).toISOString(), summary: null });
    const { stories, latest } = buildActu([
      a("Institut Pasteur : une piste de rémission du VIH", "Le Monde", 8),
      a("VIH : l'Institut Pasteur ouvre une piste de rémission", "HuffPost", 9),
      a("Un article isolé sur la météo", "Ouest-France", 10),
    ]);
    expect(stories).toHaveLength(1);
    expect(stories[0]?.outlets.sort()).toEqual(["HuffPost", "Le Monde"]);
    expect(latest.map((x) => x.source)).toEqual(["Ouest-France", "HuffPost", "Le Monde"]);
  });
});

describe("Actu : regroupement strict", async () => {
  const { buildActu } = await import("@/lib/presse/actu");
  const a = (title: string, source: string, h: number) => ({ title, url: `https://ex.fr/${source}/${h}`, source, sourceUrl: null, published: new Date(Date.UTC(2026, 11, 2, h)).toISOString(), summary: null });
  it("pas d'enchaînement entre histoires voisines", () => {
    const { stories } = buildActu([
      a("Présidentielle 2027 : Tondelier enterre ses ambitions", "Le Figaro", 10),
      a("Présidentielle 2027 : Tondelier rejoint Mélenchon", "Le Monde", 9),
      a("Présidentielle 2027 : Lecornu face au 49.3 et au budget", "Ouest-France", 8),
      a("Budget 2027 : Lecornu pourrait utiliser le 49.3", "Libération", 7),
    ]);
    expect(stories.map((s) => s.outlets.sort().join("+"))).toEqual(["Le Figaro+Le Monde", "Libération+Ouest-France"]);
  });
});

describe("Actu : blocs horaires du fil", async () => {
  const { timeBucket } = await import("@/lib/presse/actu");
  it("dans l'heure, matin, après-midi, soir, hier, jour nommé", () => {
    const now = new Date(2026, 11, 2, 20, 30);
    expect(timeBucket(new Date(2026, 11, 2, 20, 0).toISOString(), now)).toBe("Dans l'heure");
    expect(timeBucket(new Date(2026, 11, 2, 9).toISOString(), now)).toBe("Ce matin");
    expect(timeBucket(new Date(2026, 11, 2, 14).toISOString(), now)).toBe("Cet après-midi");
    expect(timeBucket(new Date(2026, 11, 2, 18, 30).toISOString(), now)).toBe("Ce soir");
    expect(timeBucket(new Date(2026, 11, 1, 22).toISOString(), now)).toBe("Hier");
    expect(timeBucket(new Date(2026, 10, 29, 10).toISOString(), now)).toBe("Dimanche 29 novembre");
    expect(timeBucket(null, now)).toBe("Sans date");
  });
});
