import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Réglages de la personne, faits dans la page Réglages : <dossier des données>/reglages.json.
 * Ils s'appliquent par-dessus config/tendances.json, qui reste le réglage par défaut :
 * une mise à jour de Newsa ne les écrase pas.
 */

export const AddedFeedSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  url: z.string().url().max(500),
  zone: z.string().min(1),
  theme: z.string().min(1),
});

export const UserSettingsSchema = z.object({
  /** IA qui rédige ; absente = celle de .env.local (NEWSA_SYNTH_PROVIDER). */
  ia: z.enum(["claude-code", "ollama", "none"]).optional(),
  /** Modèle Ollama, par exemple « qwen3:8b ». */
  ollamaModele: z.string().trim().min(1).max(100).optional(),
  /** Langue des briefs ; absente = celle de .env.local. */
  langue: z.string().trim().min(1).max(40).optional(),
  /** Zones retirées du tableau (point du matin, Tendances, Actu). */
  zonesMasquees: z.array(z.string()).default([]),
  /** Thèmes retirés des Tendances (« tout » reste toujours). */
  themesMasques: z.array(z.string()).default([]),
  /** Flux de presse par défaut retirés, par adresse. */
  fluxRetires: z.array(z.string()).default([]),
  fluxAjoutes: z.array(AddedFeedSchema).default([]),
  /** Subreddits remplacés, par « zone/thème ». */
  reddit: z.record(z.string(), z.array(z.string())).default({}),
  /** Onglets du Radar masqués. */
  radarMasque: z.array(z.string()).default([]),
});

export type UserSettings = z.infer<typeof UserSettingsSchema>;
export type AddedFeed = z.infer<typeof AddedFeedSchema>;

const EMPTY: UserSettings = UserSettingsSchema.parse({});
const file = (dataDir: string) => path.join(dataDir, "reglages.json");

/** Fichier absent ou abîmé : réglages par défaut (jamais d'erreur, la page doit s'ouvrir). */
export function readUserSettings(dataDir: string): UserSettings {
  try {
    const res = UserSettingsSchema.safeParse(JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ file(dataDir), "utf8")));
    return res.success ? res.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Vrai dès que la personne a enregistré ses sources une fois (fin du premier lancement). */
export const userSettingsSaved = (dataDir: string) => fs.existsSync(file(dataDir));

export function writeUserSettings(dataDir: string, s: UserSettings): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${file(dataDir)}.tmp`;
  fs.writeFileSync(/* turbopackIgnore: true */ tmp, `${JSON.stringify(UserSettingsSchema.parse(s), null, 2)}\n`);
  fs.renameSync(tmp, file(dataDir));
}

/** « r/france, rance » → ["france", "rance"] : sans préfixe, sans doublon. Pure, testée. */
export function parseSubreddits(text: string): string[] {
  const names = text
    .split(/[\s,;]+/)
    .map((s) => s.replace(/^\/?r\//i, "").trim())
    .filter((s) => /^[A-Za-z0-9_]{2,21}$/.test(s));
  return [...new Set(names)];
}
