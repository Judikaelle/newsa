/** Préférences d'affichage, gardées dans des cookies (lus côté serveur : pas de flash au chargement). */

export const THEMES = [
  { id: "auto", label: "Auto" },
  { id: "clair", label: "Clair" },
  { id: "sombre", label: "Sombre" },
  { id: "sepia", label: "Sépia" },
  { id: "ardoise", label: "Ardoise" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_COOKIE = "newsa-theme";
export const SCALE_COOKIE = "newsa-taille";
export const SCALES = [0.9, 1, 1.12, 1.25, 1.4] as const;

export function parseTheme(v: string | undefined): ThemeId {
  return THEMES.some((t) => t.id === v) ? (v as ThemeId) : "auto";
}

export function parseScale(v: string | undefined): number {
  const n = Number(v);
  return (SCALES as readonly number[]).includes(n) ? n : 1;
}
