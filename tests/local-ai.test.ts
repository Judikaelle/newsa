import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compareToLocal, fitOn, localModels, parseNvidiaSmi, parseParamCount, pcBadges, q4GiB, type LocalModel } from "@/lib/local-ai";

const hw = { gpu: "NVIDIA GeForce RTX 5080", vramGiB: 15.9, ramGiB: 62 };
const glm: LocalModel = { name: "glm-4.7-flash", params: 29.9e9, quant: "Q4_K_M", sizeGiB: 17.7, kind: "llm", moe: true, installedAt: "2026-10-01T00:00:00Z" };
const bge: LocalModel = { name: "bge-m3", params: 566.7e6, quant: "F16", sizeGiB: 1.1, kind: "embedding", moe: false, installedAt: "2026-10-01T00:00:00Z" };

describe("IA locale", () => {
  it("lit nvidia-smi et les tailles d'Ollama", () => {
    expect(parseNvidiaSmi("NVIDIA GeForce RTX 5080, 16303\n")).toEqual({ gpu: "NVIDIA GeForce RTX 5080", vramGiB: 15.9 });
    expect(parseNvidiaSmi("")).toBeNull();
    expect(parseParamCount("29.9B")).toBeCloseTo(29.9e9);
    expect(parseParamCount("566.70M")).toBeCloseTo(566.7e6);
    expect(parseParamCount("?")).toBeNull();
  });
  it("estime si un modèle tient", () => {
    expect(q4GiB(8e9)).toBeCloseTo(6.16, 1);
    expect(fitOn(14e9, hw).fit).toBe("vram");
    expect(fitOn(29.9e9, hw).fit).toBe("mixte"); // ton glm-4.7-flash : déborde un peu, tourne grâce au MoE
    expect(fitOn(70e9, hw).fit).toBe("mixte");
    expect(fitOn(120e9, hw).fit).toBe("trop");
    expect(fitOn(1.1e12, hw).fit).toBe("trop");
  });
  it("reconnaît un modèle déjà installé", () => {
    expect(compareToLocal({ id: "zai-org/GLM-4.7-Flash", params: 30e9, kind: "llm", createdAt: null }, [glm, bge]).installed?.name).toBe("glm-4.7-flash");
    expect(compareToLocal({ id: "BAAI/bge-m3", params: 5.6e8, kind: "embedding", createdAt: null }, [glm, bge]).installed?.name).toBe("bge-m3");
  });
  it("propose une comparaison : même usage, taille voisine, plus récent", () => {
    const newer = "2026-11-20T00:00:00Z";
    expect(compareToLocal({ id: "x/Qwen-27B", params: 27e9, kind: "llm", createdAt: newer }, [glm, bge]).rival?.name).toBe("glm-4.7-flash");
    expect(compareToLocal({ id: "x/Tiny-1B", params: 1e9, kind: "llm", createdAt: newer }, [glm, bge]).rival).toBeNull();
    expect(compareToLocal({ id: "x/Old-27B", params: 27e9, kind: "llm", createdAt: "2025-01-01T00:00:00Z" }, [glm]).rival).toBeNull();
    expect(compareToLocal({ id: "x/embed-600m", params: 6e8, kind: "embedding", createdAt: newer }, [glm, bge]).rival?.name).toBe("bge-m3");
  });
  it("repères du Radar", () => {
    const b = (id: string, params: number, moe = false, task = "text-generation") => pcBadges({ id, createdAt: "2026-11-20T00:00:00Z", model: { params, moe, task } }, hw, [glm]);
    expect(b("x/Small-8B", 8e9).map((x) => x.text)).toEqual(["Rapide sur ton PC"]);
    expect(b("x/Moe-30B-A3B", 30e9, true).map((x) => x.text)).toEqual(["Possible sur ton PC (MoE)", "À comparer à ton glm-4.7-flash"]);
    expect(b("x/Dense-32B", 32e9).map((x) => x.text)).toEqual(["Lent sur ton PC", "À comparer à ton glm-4.7-flash"]);
    expect(b("x/Huge", 1.1e12).map((x) => x.text)).toEqual(["Trop gros pour ton PC"]);
    expect(b("zai-org/GLM-4.7-Flash", 30e9, true).map((x) => x.text)).toEqual(["Installé chez toi"]);
    expect(b("x/Image", 12e9, false, "text-to-image")).toEqual([]);
  });
  it("lit les manifestes Ollama sur le disque", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newsa-ollama-"));
    const man = path.join(dir, "manifests", "registry.ollama.ai", "library", "glm-4.7-flash");
    fs.mkdirSync(man, { recursive: true });
    fs.mkdirSync(path.join(dir, "blobs"));
    fs.writeFileSync(path.join(dir, "blobs", "sha256-abc"), JSON.stringify({ model_family: "glm4moelite", model_type: "29.9B", file_type: "Q4_K_M" }));
    fs.writeFileSync(
      path.join(man, "latest"),
      JSON.stringify({ config: { digest: "sha256:abc" }, layers: [{ mediaType: "application/vnd.ollama.image.model", size: 18138 * 1024 ** 2 }] }),
    );
    expect(localModels(dir)).toEqual([expect.objectContaining({ name: "glm-4.7-flash", params: 29.9e9, quant: "Q4_K_M", kind: "llm", moe: true, sizeGiB: 17.7 })]);
    expect(localModels(path.join(dir, "absent"))).toEqual([]);
  });
});
