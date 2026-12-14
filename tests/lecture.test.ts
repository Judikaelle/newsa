import { describe, expect, it } from "vitest";
import { extractReading, htmlToMarkdown, publicUrl, readableUrl } from "@/lib/presse/lecture";

const para = (n: number) => Array.from({ length: n }, (_, i) => `<p>Paragraphe ${i + 1} : ${"une phrase d'article assez longue pour compter. ".repeat(4)}</p>`).join("");

describe("Mode lecture", () => {
  it("ouvre dans Newsa les pages d'articles, pas Google News ni les vidéos", () => {
    expect(readableUrl("https://www.franceinfo.fr/monde/article_1.html")).toBe(true);
    expect(readableUrl("https://news.google.com/rss/articles/CBMi")).toBe(false);
    expect(readableUrl("https://www.youtube.com/watch?v=x")).toBe(false);
    expect(readableUrl("javascript:alert(1)")).toBe(false);
  });

  it("ne va chercher que des adresses publiques", () => {
    expect(publicUrl("https://www.lefigaro.fr/a")).toBe(true);
    expect(publicUrl("http://127.0.0.1:3030/reglages")).toBe(false);
    expect(publicUrl("http://localhost/")).toBe(false);
    expect(publicUrl("http://192.168.1.1/")).toBe(false);
    expect(publicUrl("http://[::1]/")).toBe(false);
    expect(publicUrl("https://exemple.fr:8080/")).toBe(false);
    expect(publicUrl("file:///etc/passwd")).toBe(false);
  });

  it("garde la structure en Markdown, sans HTML ni lien dangereux", () => {
    const md = htmlToMarkdown(
      `<h2>Le contexte</h2><p>Un <strong>fait</strong> et un <a href="/suite">lien</a>, puis <a href="javascript:alert(1)">piège</a>.</p>
       <ul><li>premier</li><li>second</li></ul><blockquote><p>Une citation</p></blockquote>
       <figure><img src="//img.exemple.fr/a.jpg" alt="Photo"><figcaption>Légende</figcaption></figure><script>alert(1)</script>`,
      "https://exemple.fr/article",
    );
    expect(md).toBe(
      "## Le contexte\n\nUn **fait** et un [lien](https://exemple.fr/suite), puis piège.\n\n- premier\n- second\n\n> Une citation\n\n![Photo](https://img.exemple.fr/a.jpg)\n\n*Légende*",
    );
  });

  it("extrait le texte d'un article, signale un article réservé aux abonnés, refuse une page sans texte", () => {
    const page = (body: string) => `<html><head><title>Un titre</title><meta property="og:site_name" content="Le Journal"></head><body><nav>Menu</nav><article><h1>Un titre</h1>${body}</article><footer>Pied</footer></body></html>`;
    const full = extractReading(page(para(12)), "https://exemple.fr/a");
    expect(full).toMatchObject({ ok: true, title: "Un titre", site: "Le Journal", partial: false });
    expect(full.ok && full.markdown).toContain("Paragraphe 12");
    expect(full.ok && full.markdown).not.toContain("Menu");
    const premium = extractReading(page(`<p>Article réservé aux abonnés</p>${para(3)}`), "https://exemple.fr/b");
    expect(premium).toMatchObject({ ok: true, partial: true });
    expect(extractReading("<html><body><p>Activez JavaScript</p></body></html>", "https://exemple.fr/c").ok).toBe(false);
  });
});

describe("Lignes parasites", () => {
  it("retire date, signature, durée de lecture, encarts et étiquettes, garde le texte", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    const lede = "L'Arcom a infligé lundi à la chaîne deux amendes record, et lui a imposé la lecture d'un communiqué.";
    const out = withoutClutter(
      [
        "![Photo du chef Raoni](https://img.exemple.fr/a.jpg)",
        "Inside Story",
        "Evaristo Sa/AFP via Getty Images",
        "20 Minutes avec AFP",
        "Par Le Figaro avec AFP",
        lede,
        "Publié le : 14/12/2026 - 18:26",
        "Publié le 14/12/2026 16:20    Mis à jour le 14/12/2026 17:43",
        "2 min Temps de lecture",
        "Temps de lecture : 1min",
        "France Télévisions",
        "Article premium,  Réservé aux abonnés",
        "Figure caption, Putin: War in Ukraine 'not an invasion'",
        "Published On 14 Dec 2026",
        "Passer la publicité",
        "À lire aussiAppel à fermer CNews : une pétition récolte plus de 600 000 signatures",
        "## Le rejet de Marine Le Pen",
        "Il a ajouté : « Par principe, nous refusons. »",
        "Fin",
        "*Image de couverture : m © France 24*",
        "05:29",
        "05:29 min",
        "A retrouver dans l’émission",
        "Par :",
        "![](https://img.exemple.fr/auteur.jpg)",
        "Pour afficher ce contenu YouTube, il est nécessaire d'autoriser les cookies de mesure d'audience et de publicité.",
        "Vidéo par :",
        "![](https://img.exemple.fr/auteur2.jpg)",
        "Mots-clés associés",
      ],
      { title: "Un titre", byline: "Clara Guilliet" },
    );
    expect(out).toEqual(["![Photo du chef Raoni](https://img.exemple.fr/a.jpg)", lede, "Putin: War in Ukraine 'not an invasion'", "## Le rejet de Marine Le Pen", "Il a ajouté : « Par principe, nous refusons. »", "Fin"]);
  });

  it("retire un fil d'Ariane en tête, pas une vraie liste plus loin", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    const body = "Un premier vrai paragraphe de l'article, avec assez de mots pour compter comme du texte.";
    const list = "- premier point de l'article\n- second point";
    expect(withoutClutter(["1. [A la une](https://x.fr)\n2. [Émissions](https://x.fr/e)", body, "- Un\n- Deux"], {})).toEqual([body, "- Un\n- Deux"]);
    expect(withoutClutter([list, body], {})).toEqual([list, body]);
    // Un message de cookies ne compte pas comme paragraphe : l'étiquette qui suit reste « en tête ».
    expect(withoutClutter(["Pour afficher ce contenu YouTube, il est nécessaire d'autoriser les cookies de mesure d'audience.", "Questions directes", body], {})).toEqual([body]);
  });

  it("retire un intertitre de rubrique avant le texte, pas après", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    const body = "Runners from around the world travel to Antarctica to take part in the extreme-endurance ice marathon.";
    expect(withoutClutter(["## [NewsFeed](https://aj.com/n)", body, "## Results"], {})).toEqual([body, "## Results"]);
  });

  it("retire le bouton « hide caption » de NPR", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    expect(withoutClutter(["Rescuers in Gansu. **Xinhua via AP** **hide caption**"], {})).toEqual(["Rescuers in Gansu. **Xinhua via AP**"]);
  });

  it("ne touche jamais à un long paragraphe, même s'il commence par « Par »", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    const long = `Par ailleurs, ${"le gouvernement a présenté un plan détaillé. ".repeat(5)}`;
    expect(withoutClutter([long], {})).toEqual([long]);
  });
});

describe("Image d'ouverture", () => {
  it("sort la première image et sa légende si elles précèdent le texte", async () => {
    const { splitLeadImage } = await import("@/lib/presse/lecture");
    const body = "Un premier vrai paragraphe de l'article, avec assez de mots pour compter comme du texte.";
    expect(splitLeadImage(`![Raoni](https://img.fr/a.jpg)\n\n*Raoni en 2019. (AFP)*\n\n${body}`)).toEqual({
      image: { src: "https://img.fr/a.jpg", alt: "Raoni", caption: "Raoni en 2019. (AFP)" },
      rest: body,
    });
    // Juste après le chapô, elle devient aussi l'image d'ouverture.
    expect(splitLeadImage(`${body}\n\n![x](https://img.fr/b.jpg)`)).toEqual({ image: { src: "https://img.fr/b.jpg", alt: "x", caption: null }, rest: body });
    // Légende sans italique qui reprend le texte alternatif (NPR).
    const npr = "In this photo provided by Xinhua, rescuers prepare to depart. **Xinhua via AP**";
    expect(splitLeadImage(`![In this photo released by Xinhua](https://img.fr/n.jpg)\n\n${npr}\n\n${body}`).image?.caption).toBe(npr.replace(/\*\*/g, ""));
    // Adresse avec parenthèses (franceinfo : filters:format(jpg)).
    const src = "https://www.franceinfo.fr/pictures/a/filters:format(jpg)/b.jpg";
    expect(splitLeadImage(`![x](${src})\n\n${body}`).image?.src).toBe(src);
    // Plus loin dans le texte, elle reste à sa place.
    const later = `${body}\n\n${body}\n\n![x](https://img.fr/b.jpg)`;
    expect(splitLeadImage(later)).toEqual({ image: null, rest: later });
  });
});

describe("Même image en deux tailles", () => {
  it("reconnaît la grande version d'une vignette par son nom de fichier", async () => {
    const { sameImage } = await import("@/lib/presse/lecture");
    expect(sameImage("https://f.fr/p/432x243/filters:format(jpg)/2026/6b200ca813aef.jpg", "https://f.fr/p/1500x843/2026/6b200ca813aef.jpg")).toBe(true);
    expect(sameImage("https://f.fr/a/photo1.jpg?w=400", "https://f.fr/b/photo2.jpg")).toBe(false);
    expect(sameImage("https://f.fr/image.jpg", null)).toBe(false);
  });
});

describe("Images des sites", () => {
  it("ignore une adresse modèle ${formatId} et prend la vraie (DW)", async () => {
    const { htmlToMarkdown } = await import("@/lib/presse/lecture");
    const md = htmlToMarkdown('<img src="https://static.dw.com/image/1_${formatId}.jpg" srcset="https://static.dw.com/image/1_6.jpg 940w" alt="ECB"><figcaption>Bills by the 2030sImage: Michael Probst/AP</figcaption>', "https://dw.com/a");
    expect(md).toBe("![ECB](https://static.dw.com/image/1_6.jpg)\n\n*Bills by the 2030s · Image: Michael Probst/AP*");
    expect(htmlToMarkdown('<img src="https://x.fr/a_${formatId}.jpg" alt="x"><p>Texte</p>', "https://x.fr")).toBe("Texte");
  });
});

describe("Nettoyage par l'IA", () => {
  const md = ["Menu", "Publié hier", "Un long paragraphe de l'article qui raconte l'essentiel de l'histoire, avec des détails.", "Un autre paragraphe tout aussi important pour comprendre la suite.", "Partager"].join("\n\n");

  it("numérote les blocs pour l'IA", async () => {
    const { aiCleanPrompt } = await import("@/lib/presse/lecture");
    expect(aiCleanPrompt("T", md)).toContain("[0] Menu\n[1] Publié hier");
  });

  it("retire seulement les blocs choisis, sans toucher au texte", async () => {
    const { applyAiClean } = await import("@/lib/presse/lecture");
    expect(applyAiClean(md, 'Voici : {"retirer":[0,1,4,99,"x"]}')).toBe(md.split("\n\n").slice(2, 4).join("\n\n"));
  });

  it("refuse une réponse illisible ou qui viderait l'article", async () => {
    const { applyAiClean } = await import("@/lib/presse/lecture");
    expect(applyAiClean(md, "je ne sais pas")).toBeNull();
    expect(applyAiClean(md, '{"retirer":"tout"}')).toBeNull();
    expect(applyAiClean(md, '{"retirer":[2,3]}')).toBeNull();
  });
});

describe("Toutes les sources (relevé du 14/12)", () => {
  it("retire listes de liens, intertitres-liens, initiales et promos de newsletter", async () => {
    const { withoutClutter } = await import("@/lib/presse/lecture");
    const body = "Un premier vrai paragraphe de l'article, avec assez de mots pour compter comme du texte.";
    expect(
      withoutClutter(
        [
          "- [\"C'est un métier très stressant\" : le syndicat surveille](https://f.fr/a)\n- [Autre article](https://f.fr/b)",
          "## [Lagarde's Davos job face ECB staff scrutiny](https://politico.eu/x)",
          "J.D.",
          "- [Accueil](https://www.telerama.fr/)\n- [Cinéma](https://www.telerama.fr/cinema/)\n- Le vieil homme et l'enfant",
          "Vous avez refusé les cookies publicitaires. Soutenez notre journal autrement ❤",
          "*Want to stay on top of biotech? [Sign up](https://statnews.com/signup) to get our newsletter.*",
          body,
          "- Un point de l'article avec [un lien](https://x.fr) au milieu",
        ],
        {},
      ),
    ).toEqual([body, "- Un point de l'article avec [un lien](https://x.fr) au milieu"]);
  });

  it("les pages vidéo s'ouvrent sur le site", async () => {
    const { readableUrl } = await import("@/lib/presse/lecture");
    expect(readableUrl("https://www.france24.com/fr/vid%C3%A9o/20261214-royaume-uni")).toBe(false);
    expect(readableUrl("https://www.bbc.co.uk/news/videos/cq4gn7yvndzzo")).toBe(false);
    expect(readableUrl("https://www.aljazeera.com/video/inside-story/2026/12/14/x")).toBe(false);
    expect(readableUrl("https://www.bbc.co.uk/news/articles/cwe9kepe14mdo")).toBe(true);
  });

  it("un article court mais complet n'est pas « partiel » ; une page d'abonné l'est", async () => {
    const { extractReading } = await import("@/lib/presse/lecture");
    const p = "Le conseil municipal a voté lundi soir le nouveau plan de circulation du centre-ville, après trois heures de débat animé. ";
    const page = (body: string) => `<html><head><title>Vote</title></head><body><article><h1>Vote</h1>${body}</article></body></html>`;
    const short = extractReading(page(`<p>${p.repeat(4)}</p><p>${p.repeat(4)}</p>`), "https://x.fr/a");
    expect(short.ok && short.partial).toBe(false);
    const paid = extractReading(page(`<p>Article réservé aux abonnés.</p><p>${p.repeat(4)}</p><p>${p.repeat(4)}</p>`), "https://x.fr/b");
    expect(paid.ok && paid.partial).toBe(true);
    const none = extractReading("<html><body><p>Cet article est réservé aux abonnés. Connectez-vous.</p></body></html>", "https://x.fr/c");
    expect(none.ok ? "" : none.reason).toMatch(/abonnés/);
  });
});
