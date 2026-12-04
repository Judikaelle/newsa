import { describe, expect, it } from "vitest";
import { jdhQuery, parseJdhTop, radarFilters } from "@/lib/radar";

describe("Journal du Hacker", () => {
  it("adresses : à la une, sujet, période", () => {
    expect(jdhQuery({ tag: null, lbPeriod: "maintenant" })).toBe("https://www.journalduhacker.net/hottest.json");
    expect(jdhQuery({ tag: "auto-hébergement", lbPeriod: "maintenant" })).toBe("https://www.journalduhacker.net/t/auto-h%C3%A9bergement.json");
    expect(jdhQuery({ tag: null, lbPeriod: "semaine" })).toBe("https://www.journalduhacker.net/top/1w");
    expect(radarFilters({ tag: "intelligence artificielle" }).tag).toBe("intelligence artificielle");
  });

  it("page « top »", () => {
    const page = `<li id="story_i9ncev" data-shortid="i9ncev" class="story">
  <div class="voters"><a class="upvoter" href="/login"></a><div class="score">6</div></div>
  <span class="link"><a href="https://framablog.org/peertube-v9/">PeerTube v9 : voir &amp; grand</a></span>
  <span class="tags"><a href="/t/vid%C3%A9o"
            class="tag tag_vidéo"
            title="">vidéo</a></span>
  <a href="/s/i9ncev/peertube_v9">pas de commentaire</a>
<div class="mobile_comments zero" style="display: none;"><a href="/s/i9ncev/peertube_v9">3</a></div></li>`;
    const [it] = parseJdhTop(page);
    expect(it).toMatchObject({
      title: "PeerTube v9 : voir & grand",
      url: "https://framablog.org/peertube-v9/",
      metric: "6 points",
      chips: ["vidéo"],
      discussionUrl: "https://www.journalduhacker.net/s/i9ncev/peertube_v9",
    });
    expect(it!.extra[0]).toBe("3 commentaires");
  });
});
