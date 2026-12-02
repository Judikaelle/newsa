import { z } from "zod";

/**
 * Contrats JSON versionnés du moteur last30days (`--emit=json`, profil « agent »).
 * Référence : engine/docs/reference/json-export.md.
 *
 * - Recherche : schema_version 1.x (1.4 au moment de l'écriture).
 * - Comparaison « A vs B » : enveloppe { comparison: true, entities, reports[] }.
 * - Tendances (--discover) : contrat séparé, schema_version 1.x, kind "discovery".
 *
 * Politique : une version mineure ne fait qu'ajouter des champs (ignorés ici) ;
 * une version majeure inconnue est refusée plutôt que mal interprétée.
 */

export const SUPPORTED_MAJOR = 1;

export class EngineContractError extends Error {
  override readonly name = "EngineContractError";
}

/** États de source qui signalent une couverture incomplète (≠ « pas de discussion »). */
export const FAILURE_STATES: ReadonlySet<string> = new Set([
  "partial",
  "rate-limited",
  "auth-failed",
  "payment-required",
  "unreachable",
  "timeout",
  "schema-drift",
  "error",
]);

const SchemaVersion = z
  .string()
  .regex(/^\d+\.\d+$/, "schema_version doit être de la forme majeur.mineur")
  .refine((v) => Number(v.split(".")[0]) === SUPPORTED_MAJOR, {
    message: `version majeure non prise en charge (attendu ${SUPPORTED_MAJOR}.x)`,
  });

/** Un état inconnu (ajouté par une version mineure future) reste une chaîne. */
const SourceStatus = z.record(z.string(), z.string());

const Engagement = z.record(z.string(), z.unknown());

const ClusterSchema = z.object({
  title: z.string(),
  summary: z.string().default(""),
  sources: z.array(z.string()).default([]),
  engagement_total: z.number().default(0),
});

const ResultSchema = z.object({
  candidate_id: z.string().optional(),
  title: z.string(),
  source: z.string(),
  url: z.string().default(""),
  published_at: z.string().optional(),
  summary: z.string().default(""),
  engagement: Engagement.default({}),
  relevance_score: z.number().default(0),
  cluster: z.number().int().nonnegative().optional(),
});

const ResearchReportSchema = z.object({
  schema_version: SchemaVersion,
  query: z.string(),
  generated_at: z.string(),
  window_days: z.number(),
  source_status: SourceStatus.default({}),
  freshness_verdicts: z.array(z.unknown()).default([]),
  clusters: z.array(ClusterSchema).default([]),
  results: z.array(ResultSchema).default([]),
  usage: z.unknown().optional(),
});

const ComparisonSchema = z.object({
  schema_version: SchemaVersion,
  comparison: z.literal(true),
  entities: z.array(z.string()),
  reports: z.array(z.object({ entity: z.string(), report: ResearchReportSchema })).min(1),
});

const DiscoveryResultSchema = z.object({
  rank: z.number().int(),
  topic: z.string(),
  why_spiking: z.string().default(""),
  momentum: z.string().default("building"),
  velocity_score: z.number().default(0),
  sources: z.array(z.string()).default([]),
  engagement: z.record(z.string(), z.unknown()).default({}),
  command: z.string().default(""),
  evidence_urls: z.array(z.string()).default([]),
  top_comment: z.unknown().optional(),
  corroboration_count: z.number().int().default(0),
  podcast_angle: z.string().nullable().optional(),
  x_article_angle: z.string().nullable().optional(),
  previously_surfaced_count: z.number().default(0),
  last_surfaced: z.string().nullable().optional(),
  covered: z.boolean().default(false),
});

const DiscoverySchema = z.object({
  schema_version: SchemaVersion,
  kind: z.literal("discovery"),
  domain: z.string().default(""),
  generated_at: z.string(),
  window_days: z.number(),
  source_status: SourceStatus.default({}),
  feeds: z.unknown().optional(),
  results: z.array(DiscoveryResultSchema).default([]),
  warnings: z.array(z.unknown()).default([]),
  outcome: z.string().default("ok"),
  weak_signal: z.string().nullable().default(null),
});

export type ResearchReport = z.infer<typeof ResearchReportSchema>;
export type ResearchResult = z.infer<typeof ResultSchema>;
export type ResearchCluster = z.infer<typeof ClusterSchema>;
export type DiscoveryReport = z.infer<typeof DiscoverySchema>;
export type DiscoveryResult = z.infer<typeof DiscoveryResultSchema>;

export type ParsedResearch =
  | { readonly kind: "single"; readonly report: ResearchReport }
  | {
      readonly kind: "comparison";
      readonly entities: readonly string[];
      readonly reports: ReadonlyArray<{ readonly entity: string; readonly report: ResearchReport }>;
    };

function parseJson(raw: string, what: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    const head = raw.trim().slice(0, 200);
    throw new EngineContractError(`Le moteur a renvoyé une sortie illisible pour ${what} (JSON attendu).${head ? `\nDébut : ${head}` : ""}`);
  }
}

function check<T>(schema: z.ZodType<T>, data: unknown, what: string): T {
  const res = schema.safeParse(data);
  if (!res.success) {
    throw new EngineContractError(`Contrat JSON du moteur non respecté (${what}) :\n${z.prettifyError(res.error)}`);
  }
  return res.data;
}

/** Parse et valide la sortie d'une recherche (simple ou comparaison). */
export function parseResearchJson(raw: string): ParsedResearch {
  const data = parseJson(raw, "la recherche");
  if (data && typeof data === "object" && (data as { comparison?: unknown }).comparison === true) {
    const c = check(ComparisonSchema, data, "comparaison");
    return { kind: "comparison", entities: c.entities, reports: c.reports };
  }
  return { kind: "single", report: check(ResearchReportSchema, data, "recherche") };
}

/** Parse et valide la sortie d'un balayage de tendances (--discover). */
export function parseDiscoveryJson(raw: string): DiscoveryReport {
  return validateDiscovery(parseJson(raw, "les tendances"));
}

/** Valide un rapport de découverte déjà décodé. */
export function validateDiscovery(data: unknown): DiscoveryReport {
  return check(DiscoverySchema, data, "tendances");
}

/** Liste uniforme des rapports : un seul (label null) ou un par entité comparée. */
export function reportsOf(parsed: ParsedResearch): Array<{ label: string | null; report: ResearchReport }> {
  return parsed.kind === "single"
    ? [{ label: null, report: parsed.report }]
    : parsed.reports.map((r) => ({ label: r.entity, report: r.report }));
}
