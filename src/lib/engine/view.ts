import { FAILURE_STATES, type ResearchReport, type ResearchResult } from "./schema";

const STATE_TEXT: Readonly<Record<string, string>> = {
  ok: "a répondu",
  "no-results": "aucun résultat",
  partial: "partielle",
  "rate-limited": "limite de requêtes atteinte",
  "auth-failed": "identifiants refusés",
  "payment-required": "crédits épuisés",
  unreachable: "injoignable",
  timeout: "délai dépassé",
  "schema-drift": "format inattendu",
  "skipped-unconfigured": "non configurée",
  error: "erreur",
};

/** Libellé français d'un état de source du moteur. */
export function stateText(state: string): string {
  return STATE_TEXT[state] ?? state;
}

export interface SourceHealth {
  /** Sources qui ont renvoyé au moins un élément. */
  readonly active: string[];
  /** Sources en échec : leur silence ne prouve rien. */
  readonly failing: Array<{ source: string; state: string }>;
}

/** Sources du moteur couvertes par la recherche presse de Newsa (Google News + flux). */
const WEB_SOURCES: ReadonlySet<string> = new Set(["grounding", "web"]);

/**
 * La panne d'une source compte-t-elle ? La recherche Web du moteur (sans clé chez
 * l'utilisateur) n'est pas un trou quand la presse a trouvé des articles. Pure, testée.
 */
export function failureMatters(source: string, pressFound: boolean): boolean {
  return !(pressFound && WEB_SOURCES.has(source));
}

export function sourceHealth(report: ResearchReport, opts: { pressFound?: boolean } = {}): SourceHealth {
  const entries = Object.entries(report.source_status);
  return {
    active: entries.filter(([, s]) => s === "ok" || s === "partial").map(([k]) => k),
    failing: entries
      .filter(([k, s]) => FAILURE_STATES.has(s) && failureMatters(k, Boolean(opts.pressFound)))
      .map(([source, state]) => ({ source, state })),
  };
}

export interface ClusterView {
  readonly index: number;
  readonly title: string;
  readonly summary: string;
  readonly sources: string[];
  readonly engagement: number;
  readonly items: ResearchResult[];
}

const ITEMS_PER_CLUSTER = 4;

/**
 * Les histoires classées avec leurs preuves. Si le moteur n'a formé aucun groupe,
 * chaque résultat devient sa propre histoire pour ne rien masquer.
 */
export function clusterViews(report: ResearchReport, limit: number): ClusterView[] {
  if (!report.clusters.length) {
    return report.results.slice(0, limit).map((r, index) => ({
      index,
      title: r.title,
      summary: r.summary,
      sources: [r.source],
      engagement: 0,
      items: [r],
    }));
  }
  return report.clusters.slice(0, limit).map((c, index) => ({
    index,
    title: c.title,
    summary: c.summary,
    sources: c.sources,
    engagement: c.engagement_total,
    items: report.results.filter((r) => r.cluster === index).slice(0, ITEMS_PER_CLUSTER),
  }));
}
