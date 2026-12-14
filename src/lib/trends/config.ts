import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { config } from "@/lib/config";
import { readUserSettings, type UserSettings } from "@/lib/user-settings";

/**
 * Configuration des Tendances : config/tendances.json, modifiable à la main et
 * relue à chaque balayage (aucun redémarrage nécessaire).
 */

const FeedSchema = z.object({
  nom: z.string().min(1),
  url: z.string().url(),
  zone: z.string().min(1),
  theme: z.string().min(1),
  /** Nom du média, si le nom du flux ne suffit pas à le déduire. */
  media: z.string().optional(),
  /** « video » pour une chaîne (YouTube…) : signalée par ▶ dans les listes. */
  format: z.enum(["texte", "video"]).default("texte"),
  /** Rubriques de l'éditeur à ignorer (bons plans, promos…), comparées sans la casse. */
  ecarter: z.array(z.string()).default([]),
});

const DashboardZoneSchema = z.object({
  google_trends: z.array(z.string()).default([]),
  google_news: z.string().nullable().default(null),
  wikipedia: z.string().nullable().default(null),
  mastodon: z.string().url().nullable().default(null),
  bluesky: z.boolean().default(false),
  communautes: z.boolean().default(true),
  /** Sources spécialisées à interroger (github, huggingface, devto, producthunt, steam). */
  tech: z.array(z.enum(["github", "huggingface", "devto", "producthunt", "steam"])).default([]),
  /** Subreddits du tableau (sinon ceux de « zone/tout ») ; r/all et r/popular ne sont pas lisibles via ScrapeCreators. */
  reddit: z.array(z.string()).optional(),
});

const DashboardSchema = z.object({
  /** Heures entre deux relevés automatiques ; 0 (défaut) = au clic seulement. */
  intervalle_heures: z.number().min(0).max(48).default(0),
  zones: z.record(z.string(), DashboardZoneSchema).default({}),
});

const TrendsConfigSchema = z.object({
  zones: z.record(z.string(), z.string()),
  themes: z.record(z.string(), z.string()),
  reddit: z.record(z.string(), z.array(z.string())).default({}),
  hackernews: z.array(z.string()).default([]),
  presse: z.array(FeedSchema).default([]),
  tableau: DashboardSchema.default({ intervalle_heures: 0, zones: {} }),
});

export type PressFeed = z.infer<typeof FeedSchema>;
export type DashboardZone = z.infer<typeof DashboardZoneSchema>;
export type TrendsConfig = z.infer<typeof TrendsConfigSchema>;

export class TrendsConfigError extends Error {
  override readonly name = "TrendsConfigError";
}

export function trendsConfigPath(): string {
  // Chemin statique : un chemin calculé ferait embarquer tout le projet au build.
  return path.join(process.cwd(), "config", "tendances.json");
}

/** config/tendances.json, puis les réglages de la personne. `file` sert aux tests : lu tel quel. */
export function loadTrendsConfig(file?: string): TrendsConfig {
  const cfg = loadDefaultTrendsConfig(file);
  return file ? cfg : applyUserSettings(cfg, readUserSettings(config().dataDir));
}

/** Réglages de la personne par-dessus la configuration par défaut. Pure, testée. */
export function applyUserSettings(cfg: TrendsConfig, s: UserSettings): TrendsConfig {
  const hiddenZones = new Set(s.zonesMasquees);
  const hiddenThemes = new Set(s.themesMasques.filter((t) => t !== DEFAULT_THEME));
  const dropped = new Set(s.fluxRetires);
  return {
    ...cfg,
    themes: Object.fromEntries(Object.entries(cfg.themes).filter(([t]) => !hiddenThemes.has(t))),
    reddit: { ...cfg.reddit, ...s.reddit },
    presse: [...cfg.presse.filter((f) => !dropped.has(f.url)), ...s.fluxAjoutes.map((f) => FeedSchema.parse(f))],
    tableau: { ...cfg.tableau, zones: Object.fromEntries(Object.entries(cfg.tableau.zones).filter(([z]) => !hiddenZones.has(z))) },
  };
}

/** config/tendances.json seul, sans les réglages de la personne (page Réglages). */
export function loadDefaultTrendsConfig(file?: string): TrendsConfig {
  let raw: string;
  try {
    raw = file
      ? fs.readFileSync(/* turbopackIgnore: true */ file, "utf8")
      : fs.readFileSync(path.join(process.cwd(), "config", "tendances.json"), "utf8");
  } catch {
    throw new TrendsConfigError(`Configuration des tendances introuvable (${file ?? trendsConfigPath()}).`);
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    throw new TrendsConfigError(`${file ?? trendsConfigPath()} n'est pas un JSON valide : ${(e as Error).message}`);
  }
  const res = TrendsConfigSchema.safeParse(data);
  if (!res.success) throw new TrendsConfigError(`${file ?? trendsConfigPath()} est mal formé :\n${z.prettifyError(res.error)}`);
  return res.data;
}

/** Ce qu'on balaie pour une combinaison zone × thème. */
export interface TrendsSelection {
  readonly zone: string;
  readonly theme: string;
  readonly zoneLabel: string;
  readonly themeLabel: string;
  readonly subreddits: string[];
  readonly hackernews: boolean;
  readonly feeds: PressFeed[];
}

/**
 * Sources d'une combinaison zone × thème. Sans flux ou subreddits dédiés, on reprend
 * ceux du thème « Tout » de la zone : Claude écarte ensuite ce qui sort du thème.
 */
export function selectionFor(cfg: TrendsConfig, zone: string, theme: string): TrendsSelection {
  const key = `${zone}/${theme}`;
  const general = `${zone}/${DEFAULT_THEME}`;
  const own = cfg.presse.filter((f) => f.zone === zone && f.theme === theme);
  return {
    zone,
    theme,
    zoneLabel: cfg.zones[zone] ?? zone,
    themeLabel: cfg.themes[theme] ?? theme,
    subreddits: cfg.reddit[key] ?? cfg.reddit[general] ?? [],
    hackernews: cfg.hackernews.includes(key),
    feeds: own.length ? own : cfg.presse.filter((f) => f.zone === zone && f.theme === DEFAULT_THEME),
  };
}

export const DEFAULT_ZONE = "monde";
export const DEFAULT_THEME = "tout";
