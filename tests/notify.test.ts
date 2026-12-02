import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { CANCELLED_MESSAGE } from "@/lib/cancel";
import { notificationFor } from "@/lib/notify";
import type { Run } from "@/lib/types";

const base: Run = {
  id: "00000000-0000-4000-8000-000000000000",
  kind: "research",
  topic: "Godot 4",
  options: { depth: "quick", days: 3 },
  watchId: null,
  status: "done",
  createdAt: "2026-12-01T08:00:00Z",
  startedAt: "2026-12-01T08:00:01Z",
  finishedAt: "2026-12-01T08:03:00Z",
  reportJson: null,
  briefMd: "# Godot 4 : **la 4.6** arrive\n\n**En bref** — …",
  synthProvider: "claude-code",
  error: null,
  log: "",
  pressJson: null,
};

describe("notificationFor", () => {
  it("brief prêt : titre du brief sans Markdown", () => {
    expect(notificationFor(base)).toEqual({ title: "Brief prêt : Godot 4", body: "Godot 4 : la 4.6 arrive" });
  });
  it("veille : préfixe dédié et mention du brief brut", () => {
    const n = notificationFor({ ...base, watchId: "w1", synthProvider: "none" });
    expect(n?.title).toBe("Veille : Godot 4");
    expect(n?.body).toContain("sans IA");
  });
  it("échec : affiche l'erreur", () => {
    expect(notificationFor({ ...base, status: "failed", error: "Python introuvable" })).toEqual({
      title: "Échec : Godot 4",
      body: "Python introuvable",
    });
  });
  it("rien pour un run annulé ou encore en cours", () => {
    expect(notificationFor({ ...base, status: "failed", error: CANCELLED_MESSAGE })).toBeNull();
    expect(notificationFor({ ...base, status: "collecting" })).toBeNull();
  });
  it("tendances : les premiers sujets", () => {
    const reportJson = fs.readFileSync(new URL("./fixtures/discovery.json", import.meta.url), "utf8");
    const n = notificationFor({ ...base, kind: "discover", topic: "AI agents", options: { shallow: true }, reportJson, briefMd: null });
    expect(n?.title).toBe("Tendances prêtes : Monde · « AI agents »");
    expect(n?.body).toContain("Agent memory protocols");
  });
});
