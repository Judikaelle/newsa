import { describe, expect, it } from "vitest";
import { bestSize, pcBadges, type Hardware, type LocalModel } from "@/lib/local-ai";
import { ollamaSize, papersQuery, parseFlathub, parseOllamaLibrary, parsePapers } from "@/lib/radar";

const hw: Hardware = { gpu: "RTX 5080", vramGiB: 15.9, ramGiB: 62.6 };

describe("Ollama", () => {
  it("lit les tailles", () => {
    expect(ollamaSize("8b")).toEqual({ params: 8e9, moe: false });
    expect(ollamaSize("8x7b")).toEqual({ params: 56e9, moe: true });
    expect(ollamaSize("e4b")?.params).toBe(4e9);
    expect(ollamaSize("335m")?.params).toBe(335e6);
    expect(ollamaSize("latest")).toBeNull();
  });

  it("lit la page de la bibliothèque", () => {
    const page = `<li class="flex items-baseline border-b"><a href="/library/molmo3" class="group">
      <p class="max-w-lg break-words text-md">Ai2&#39;s open vision model.</p>
      <span class="inline-flex items-center rounded-md bg-indigo-50 px-2">vision</span>
      <span class="inline-flex items-center rounded-md bg-[#ddf4ff] px-2">4b</span>
      <span class="inline-flex items-center rounded-md bg-[#ddf4ff] px-2">8b</span>
      <span >1,437</span>
                <span class="hidden sm:flex">&nbsp;Pulls</span>
      <span class="flex items-center" title="Dec 3, 2026 8:55 PM UTC">21 hours ago</span></a></li>`;
    const [m] = parseOllamaLibrary(page);
    expect(m).toMatchObject({
      title: "molmo3",
      url: "https://ollama.com/library/molmo3",
      description: "Ai2's open vision model.",
      chips: ["vision"],
      extra: ["4b · 8b"],
      createdAt: "2026-12-03T20:55:00.000Z",
      model: { params: 8e9, moe: false, task: "text-generation" },
    });
    expect(m!.metric).toMatch(/^1\s437 téléchargements$/);
  });

  it("conseille la plus grande taille qui tient sur la carte", () => {
    const sizes = [{ label: "8b", params: 8e9 }, { label: "70b", params: 70e9 }, { label: "14b", params: 14e9 }];
    expect(bestSize(sizes, hw)?.label).toBe("14b");
    expect(bestSize([{ label: "70b", params: 70e9 }, { label: "405b", params: 405e9 }], hw)?.label).toBe("70b");
    const [b] = pcBadges({ id: "qwen9", createdAt: null, model: { params: 70e9, moe: false, task: "text-generation", sizes } }, hw, []);
    expect(b?.text).toBe("Rapide sur ton PC en 14b");
  });

  it("installé : nom exact seulement", () => {
    const local: LocalModel = { name: "nomic-embed-text", params: 137e6, quant: "F16", sizeGiB: 0.3, kind: "embedding", moe: false, installedAt: "2026-01-01T00:00:00Z" };
    const model = { params: 475e6, moe: true, task: "feature-extraction", sizes: [{ label: "475m", params: 475e6 }] };
    expect(pcBadges({ id: "nomic-embed-text", createdAt: null, model }, hw, [local])[0]?.text).toBe("Installé chez toi");
    expect(pcBadges({ id: "nomic-embed-text-v2-moe", createdAt: null, model }, hw, [local])[0]?.text).toBe("Rapide sur ton PC");
    const [bare] = parseOllamaLibrary('<a href="/library/nomic-embed-text" class="g"><span class="rounded-md bg-indigo-50">embedding</span></a>');
    expect(pcBadges({ id: bare!.title, createdAt: null, model: bare!.model }, hw, [local])[0]?.text).toBe("Installé chez toi");
  });
});

describe("Daily Papers et Flathub", () => {
  it("adresse par période", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    expect(papersQuery("jour", now)).toBe("https://huggingface.co/api/daily_papers?limit=100");
    expect(papersQuery("semaine", now)).toContain("week=2026-W49");
    expect(papersQuery("mois", now)).toContain("month=2026-12");
  });

  it("classe les articles par votes", () => {
    const items = parsePapers([
      { paper: { id: "2612.1", title: "A", upvotes: 3 }, numComments: 1 },
      { paper: { id: "2612.2", title: "B", upvotes: 40, publishedAt: "2026-12-01T00:00:00Z" }, thumbnail: "https://cdn/x.png" },
      { paper: {} },
    ]);
    expect(items.map((i) => i.title)).toEqual(["B", "A"]);
    expect(items[0]).toMatchObject({ url: "https://huggingface.co/papers/2612.2", metric: "40 votes", image: "https://cdn/x.png" });
  });

  it("met en forme les applications Flathub", () => {
    const [a] = parseFlathub(
      [{ name: "Sober", app_id: "org.vinegarhq.Sober", summary: "Roblox", main_categories: "game", installs_last_month: 1040, verification_verified: true, added_at: 1_700_000_000 }],
      "nouvelles",
    );
    expect(a).toMatchObject({ url: "https://flathub.org/apps/org.vinegarhq.Sober", chips: ["Jeu"], createdAt: "2023-11-14T22:13:20.000Z" });
    expect(a!.metric).toMatch(/^1\s040 installations ce mois$/);
    expect(a!.badges?.[0]?.text).toBe("Éditeur vérifié");
  });
});
