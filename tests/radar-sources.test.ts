import { describe, expect, it } from "vitest";
import { ollamaKey, parseFlathub, parseOllamaLibrary, uniqueByUrl, withOllamaBadges } from "@/lib/radar";

describe("Pastille Ollama", () => {
  it("lit la bibliothèque", () => {
    const page = `<a href="/library/molmo3" class="group"><span class="rounded-md bg-[#ddf4ff] px-2">4b</span><span class="rounded-md bg-[#ddf4ff] px-2">8b</span></a>
      <a href="/library/molmo3:8b">x</a><a href="/library/llama3.1" class="group"></a>`;
    expect(parseOllamaLibrary(page)).toEqual([{ name: "molmo3", sizes: ["4b", "8b"] }, { name: "llama3.1", sizes: [] }]);
  });

  it("rapproche les noms Hugging Face et Ollama", () => {
    expect(ollamaKey("Qwen/Qwen4-35B-A3B")).toBe("qwen4");
    expect(ollamaKey("unsloth/Qwen4-35B-A3B-GGUF")).toBe("qwen4");
    expect(ollamaKey("google/gemma-4-12b-it")).toBe("gemma4");
    expect(ollamaKey("meta-llama/Llama-3.1-8B-Instruct")).toBe(ollamaKey("llama3.1"));
    expect(ollamaKey("deepseek-ai/DeepSeek-V4.1-Flash")).toBe(ollamaKey("deepseek-v4.1-flash"));
    expect(ollamaKey("Qwen/Qwen3.8-Flash")).not.toBe(ollamaKey("qwen3"));
  });

  it("ajoute la pastille seulement aux modèles présents", () => {
    const items = [
      { title: "Qwen/Qwen4-35B-A3B", url: "u1", description: null, metric: "", chips: [], extra: [], createdAt: null, badges: [{ text: "GGUF", tone: "ok" as const }] },
      { title: "baidu/Unlimited-SVG", url: "u2", description: null, metric: "", chips: [], extra: [], createdAt: null },
    ];
    const [a, b] = withOllamaBadges(items, [{ name: "qwen4", sizes: ["8b", "35b-a3b"] }]);
    expect(a!.badges?.map((x) => x.text)).toEqual(["Ollama", "GGUF"]);
    expect(a!.badges?.[0]?.title).toContain("ollama run qwen4 (tailles : 8b, 35b-a3b)");
    expect(b!.badges).toBeUndefined();
  });
});

describe("Flathub", () => {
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

describe("Doublons", () => {
  it("garde le premier élément de chaque lien", () => {
    const it = (title: string, url: string) => ({ title, url, description: null, metric: "", chips: [], extra: [], createdAt: null });
    expect(uniqueByUrl([it("A", "u1"), it("B", "u2"), it("A bis", "u1")]).map((x) => x.title)).toEqual(["A", "B"]);
  });
});
