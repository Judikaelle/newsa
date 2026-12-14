import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readEnvValue, saveKey, writeEnvValue } from "@/lib/keys";
import { applyUserSettings, loadDefaultTrendsConfig } from "@/lib/trends/config";
import { parseSubreddits, readUserSettings, UserSettingsSchema, writeUserSettings } from "@/lib/user-settings";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "newsa-reglages-"));

describe("Réglages de la personne", () => {
  const def = loadDefaultTrendsConfig(path.join(process.cwd(), "config", "tendances.json"));

  it("sans réglage, la configuration par défaut est inchangée", () => {
    const cfg = applyUserSettings(def, UserSettingsSchema.parse({}));
    expect(cfg.presse).toHaveLength(def.presse.length);
    expect(Object.keys(cfg.tableau.zones)).toEqual(Object.keys(def.tableau.zones));
  });

  it("retire zones, thèmes et flux, ajoute un flux, remplace des subreddits", () => {
    const first = def.presse[0]!;
    const cfg = applyUserSettings(
      def,
      UserSettingsSchema.parse({
        zonesMasquees: ["monde"],
        themesMasques: ["sport", "tout"],
        fluxRetires: [first.url],
        fluxAjoutes: [{ nom: "Mon flux", url: "https://exemple.fr/rss", zone: "france", theme: "tech" }],
        reddit: { "france/tout": ["rance"] },
      }),
    );
    expect(Object.keys(cfg.tableau.zones)).not.toContain("monde");
    expect(cfg.zones.monde).toBe("Monde"); // les anciens relevés gardent leur nom
    expect(cfg.themes.sport).toBeUndefined();
    expect(cfg.themes.tout).toBeDefined();
    expect(cfg.presse.some((f) => f.url === first.url)).toBe(false);
    expect(cfg.presse.at(-1)).toMatchObject({ nom: "Mon flux", format: "texte", ecarter: [] });
    expect(cfg.reddit["france/tout"]).toEqual(["rance"]);
  });

  it("lit et écrit reglages.json ; un fichier abîmé redonne les valeurs par défaut", () => {
    const dir = tmp();
    expect(readUserSettings(dir).fluxRetires).toEqual([]);
    writeUserSettings(dir, UserSettingsSchema.parse({ langue: "English", radarMasque: ["steam"] }));
    expect(readUserSettings(dir)).toMatchObject({ langue: "English", radarMasque: ["steam"] });
    fs.writeFileSync(path.join(dir, "reglages.json"), "{pas du json");
    expect(readUserSettings(dir).langue).toBeUndefined();
  });

  it("nettoie une liste de subreddits", () => {
    expect(parseSubreddits("r/france, /r/rance  france; x, nom_valide")).toEqual(["france", "rance", "nom_valide"]);
  });
});

describe("Clés", () => {
  it("remplace, ajoute et retire une ligne sans toucher au reste", () => {
    const text = "# note\nA=1\nB=2\n";
    expect(writeEnvValue(text, "A", "9")).toBe("# note\nB=2\nA=9\n");
    expect(writeEnvValue(text, "C", "3")).toBe("# note\nA=1\nB=2\nC=3\n");
    expect(writeEnvValue(text, "A", "")).toBe("# note\nB=2\n");
    expect(readEnvValue('X="abc"\n', "X")).toBe("abc");
    expect(readEnvValue("X=\n", "X")).toBeNull();
  });

  it("enregistre une clé connue dans un fichier lisible par soi seul, refuse le reste", () => {
    const file = path.join(tmp(), "sous", ".env");
    saveKey("BRAVE_API_KEY", "abc", file);
    expect(fs.readFileSync(file, "utf8")).toBe("BRAVE_API_KEY=abc\n");
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(() => saveKey("PATH", "x", file)).toThrow();
    expect(() => saveKey("BRAVE_API_KEY", "a\nEVIL=1", file)).toThrow();
  });
});

describe("Installation", () => {
  it("reconnaît Python 3.12 ou plus", async () => {
    const { pythonOk } = await import("@/lib/install-check");
    expect(pythonOk("Python 3.12.3")).toBe(true);
    expect(pythonOk("Python 3.13.1")).toBe(true);
    expect(pythonOk("Python 3.11.9")).toBe(false);
    expect(pythonOk(null)).toBe(false);
  });
});
