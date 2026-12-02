export type RunKind = "research" | "discover";
export type RunStatus = "queued" | "collecting" | "synthesizing" | "done" | "failed";
export type Depth = "quick" | "default" | "deep";
export type Frequency = "daily" | "weekly";

export const TERMINAL_STATUSES: ReadonlySet<RunStatus> = new Set(["done", "failed"]);

export interface ResearchOptions {
  readonly depth: Depth;
  /** Fenêtre de recherche en jours (1–90). */
  readonly days: number;
}

export interface DiscoverOptions {
  /** true = classement sur les listings seulement (rapide, plus mince). */
  readonly shallow: boolean;
  /** Zone et thème (config/tendances.json) ; absents sur les anciens runs = monde/tout. */
  readonly zone?: string;
  readonly theme?: string;
}

export interface Run {
  readonly id: string;
  readonly kind: RunKind;
  /** Sujet (research) ou domaine (discover, chaîne vide = tendances globales). */
  readonly topic: string;
  readonly options: ResearchOptions | DiscoverOptions;
  readonly watchId: string | null;
  readonly status: RunStatus;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly reportJson: string | null;
  readonly briefMd: string | null;
  readonly synthProvider: string | null;
  readonly error: string | null;
  readonly log: string;
  /** Articles de presse trouvés pour le sujet (JSON de PressHit[]), ou null. */
  readonly pressJson: string | null;
}

export interface Watch {
  readonly id: string;
  readonly topic: string;
  readonly frequency: Frequency;
  /** Heure locale 0–23. */
  readonly hour: number;
  /** Jour de semaine 0 (dimanche) – 6, utilisé seulement en hebdomadaire. */
  readonly weekday: number;
  readonly depth: Depth;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly lastRunAt: string | null;
  readonly nextRunAt: string;
}
