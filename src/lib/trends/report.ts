import { z } from "zod";
import { validateDiscovery, type DiscoveryReport } from "../engine/schema";
import { PressReportSchema, type PressReport } from "../presse/report";

/**
 * Rapport de tendances de Newsa : deux signaux côte à côte.
 * - presse : ce dont les rédactions parlent (flux RSS regroupés par sujet) ;
 * - communaute : ce qui fait réagir (moteur last30days, Reddit / Hacker News).
 * Les anciens runs stockaient directement le JSON du moteur : ils sont relus tels quels.
 */

export type Signal<T> = { readonly ok: true; readonly report: T } | { readonly ok: false; readonly error: string } | null;

export interface TrendsReport {
  readonly kind: "tendances";
  readonly version: 1;
  readonly zone: string;
  readonly theme: string;
  readonly zone_label: string;
  readonly theme_label: string;
  readonly domain: string;
  readonly generated_at: string;
  readonly presse: Signal<PressReport>;
  readonly communaute: Signal<DiscoveryReport>;
}

const SignalShape = z.union([
  z.object({ ok: z.literal(true), report: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.string() }),
  z.null(),
]);

const EnvelopeSchema = z.object({
  kind: z.literal("tendances"),
  version: z.literal(1),
  zone: z.string(),
  theme: z.string(),
  zone_label: z.string(),
  theme_label: z.string(),
  domain: z.string().default(""),
  generated_at: z.string(),
  presse: SignalShape,
  communaute: SignalShape,
});

export function parseTrendsJson(raw: string): TrendsReport {
  const data = JSON.parse(raw) as { kind?: unknown };
  if (data && data.kind === "discovery") {
    const report = validateDiscovery(data);
    return {
      kind: "tendances",
      version: 1,
      zone: "monde",
      theme: "tout",
      zone_label: "Monde",
      theme_label: "Tout",
      domain: report.domain,
      generated_at: report.generated_at,
      presse: null,
      communaute: { ok: true, report },
    };
  }
  const env = EnvelopeSchema.parse(data);
  return {
    ...env,
    presse: env.presse && env.presse.ok ? { ok: true, report: PressReportSchema.parse(env.presse.report) } : env.presse,
    communaute: env.communaute && env.communaute.ok ? { ok: true, report: validateDiscovery(env.communaute.report) } : env.communaute,
  };
}

/** « Tendances : France · Politique », avec le mot-clé éventuel. */
export function trendsLabel(options: { zone?: string; theme?: string }, domain: string, labels?: { zone?: string; theme?: string }): string {
  const zone = labels?.zone ?? ZONE_FALLBACK[options.zone ?? "monde"] ?? options.zone ?? "Monde";
  const theme = labels?.theme ?? THEME_FALLBACK[options.theme ?? "tout"] ?? options.theme ?? "Tout";
  const scope = theme === "Tout" ? zone : `${zone} · ${theme}`;
  return `Tendances : ${scope}${domain.trim() ? ` · « ${domain.trim()} »` : ""}`;
}

const ZONE_FALLBACK: Readonly<Record<string, string>> = { monde: "Monde", france: "France" };
const THEME_FALLBACK: Readonly<Record<string, string>> = {
  tout: "Tout",
  politique: "Politique",
  economie: "Économie",
  tech: "Tech",
  science: "Science",
  sport: "Sport",
  jeux: "Jeux vidéo",
  musique: "Musique",
};

/** Titre d'un run (recherche ou tendances), pour les listes, la page et les notifications. */
export function runTitle(run: { kind: string; topic: string; options: unknown }): string {
  if (run.kind !== "discover") return run.topic;
  return trendsLabel(run.options as { zone?: string; theme?: string }, run.topic);
}
