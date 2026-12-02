import { z } from "zod";

/** Rapport « presse » des tendances, produit par Newsa (pas par le moteur). */

const ArticleSchema = z.object({
  title: z.string(),
  url: z.string(),
  source: z.string(),
  published: z.string().nullable(),
  summary: z.string().nullable().default(null),
  image: z.string().nullable().optional(),
  video: z.boolean().optional(),
});

const TopicSchema = z.object({
  rank: z.number().int(),
  name: z.string(),
  why: z.string().default(""),
  outlets: z.array(z.string()),
  /** Rédactions avec leur propre article (les reprises de dépêche à l'identique ne comptent qu'une fois). */
  independent: z.number().int().optional(),
  articles: z.array(ArticleSchema),
  latest: z.string().nullable(),
});

export const PressReportSchema = z.object({
  kind: z.literal("presse"),
  generated_at: z.string(),
  window_hours: z.number(),
  /** « claude » : regroupé par Claude ; « mots » : repli par mots communs. */
  method: z.enum(["claude", "mots"]),
  method_note: z.string().nullable().default(null),
  article_count: z.number().int(),
  feeds: z.array(
    z.object({ nom: z.string(), ok: z.boolean(), count: z.number().int(), error: z.string().optional() }),
  ),
  topics: z.array(TopicSchema),
});

export type PressReport = z.infer<typeof PressReportSchema>;
export type PressTopic = z.infer<typeof TopicSchema>;

/** Seuil de confiance : un sujet doit être repris par au moins deux rédactions. */
export const MIN_OUTLETS = 2;
