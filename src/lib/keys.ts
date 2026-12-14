import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Clés facultatives, toutes rangées dans le fichier du moteur (~/.config/last30days/.env) :
 * le moteur les relit à chaque recherche et Newsa aussi, donc aucun redémarrage.
 * Une valeur n'est jamais renvoyée vers la page ni journalisée : seulement « réglée » ou non.
 */

export interface KeyInfo {
  readonly id: string;
  readonly label: string;
  readonly unlocks: string;
  readonly howTo: string;
  readonly url: string;
  readonly secret: boolean;
}

export const KEYS: readonly KeyInfo[] = [
  {
    id: "SCRAPECREATORS_API_KEY",
    label: "ScrapeCreators",
    unlocks: "TikTok, Instagram, Threads, et Reddit dans le point du matin",
    howTo: "Crée un compte, puis copie la clé de ton tableau de bord (crédits gratuits au départ).",
    url: "https://scrapecreators.com",
    secret: true,
  },
  {
    id: "BRAVE_API_KEY",
    label: "Brave Search",
    unlocks: "la recherche web dans les recherches",
    howTo: "Offre gratuite « Data for Search », puis « API Keys ».",
    url: "https://brave.com/search/api/",
    secret: true,
  },
  {
    id: "X_BEARER_TOKEN",
    label: "X (Twitter)",
    unlocks: "X dans les recherches",
    howTo: "Portail développeur X, « Bearer Token » de ton application.",
    url: "https://developer.x.com",
    secret: true,
  },
  { id: "BSKY_HANDLE", label: "Bluesky : identifiant", unlocks: "Bluesky dans les recherches", howTo: "Ton identifiant, par exemple nom.bsky.social.", url: "https://bsky.app", secret: false },
  {
    id: "BSKY_APP_PASSWORD",
    label: "Bluesky : mot de passe d'application",
    unlocks: "Bluesky dans les recherches (avec l'identifiant)",
    howTo: "Bluesky, Réglages, Confidentialité et sécurité, Mots de passe d'application. Jamais ton mot de passe principal.",
    url: "https://bsky.app/settings/app-passwords",
    secret: true,
  },
  {
    id: "PRODUCTHUNT_TOKEN",
    label: "Product Hunt",
    unlocks: "les votes et les icônes de l'onglet Product Hunt du Radar",
    howTo: "« Create an application » (Redirect URI https://localhost), puis « Create Token ».",
    url: "https://www.producthunt.com/v2/oauth/applications",
    secret: true,
  },
];

export const engineEnvPath = () => path.join(os.homedir(), ".config", "last30days", ".env");

/** Lignes NOM=valeur d'un fichier .env. Pure, testée. */
export function readEnvValue(text: string, name: string): string | null {
  const line = text.split("\n").find((l) => l.startsWith(`${name}=`));
  const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
  return value || null;
}

/** Remplace, ajoute ou (valeur vide) retire NOM=valeur ; garde le reste du fichier tel quel. Pure, testée. */
export function writeEnvValue(text: string, name: string, value: string): string {
  const lines = text.split("\n").filter((l, i, all) => !(l.startsWith(`${name}=`)) && !(i === all.length - 1 && l === ""));
  if (value) lines.push(`${name}=${value}`);
  return `${lines.join("\n")}\n`;
}

/** Une clé : environnement du serveur d'abord, sinon le fichier du moteur. */
export function keyValue(name: string, file = engineEnvPath()): string | null {
  if (process.env[name]?.trim()) return process.env[name]!.trim();
  try {
    return readEnvValue(fs.readFileSync(/* turbopackIgnore: true */ file, "utf8"), name);
  } catch {
    return null;
  }
}

/** Enregistre une clé (valeur vide = la retirer). Fichier lisible par toi seul. */
export function saveKey(name: string, value: string, file = engineEnvPath()): void {
  if (!KEYS.some((k) => k.id === name)) throw new Error(`Clé inconnue : ${name}`);
  if (/[\r\n]/.test(value) || value.length > 500) throw new Error("Valeur invalide.");
  let text = "";
  try {
    text = fs.readFileSync(/* turbopackIgnore: true */ file, "utf8");
  } catch {
    /* premier enregistrement */
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, writeEnvValue(text, name, value.trim()), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}
