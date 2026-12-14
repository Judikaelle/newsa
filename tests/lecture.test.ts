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
