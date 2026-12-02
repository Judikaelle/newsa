import { db as getDb, type DB } from "./db";

/**
 * Consommation : chaque appel à Claude (abonnement de l'utilisateur) et chaque
 * dépense de crédits ScrapeCreators, pour l'afficher dans Réglages.
 */

export type UsageService = "claude" | "scrapecreators";

export interface UsageEvent {
  readonly service: UsageService;
  /** Usage lisible : « brief », « tendances », « fiche »… */
  readonly purpose: string;
  /** 1 par appel à Claude ; crédits débités pour ScrapeCreators. */
  readonly units: number;
  readonly ok: boolean;
  readonly detail?: Record<string, unknown>;
}

/** Enregistre un événement. Ne lève jamais : la mesure ne doit rien casser. */
export function recordUsage(e: UsageEvent, db?: DB, now: Date = new Date()): void {
  try {
    (db ?? getDb())
      .prepare(`INSERT INTO usage_events (at, service, purpose, units, ok, detail) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(now.toISOString(), e.service, e.purpose, e.units, e.ok ? 1 : 0, e.detail ? JSON.stringify(e.detail) : null);
  } catch {
    /* base indisponible : on ignore */
  }
}

export interface UsageSummary {
  readonly claude: {
    readonly today: number;
    readonly week: number;
    readonly month: number;
    readonly failedWeek: number;
    /** Volume de texte traité sur 7 jours (jetons d'entrée + de sortie), si Claude l'a indiqué. */
    readonly tokensWeek: number;
    readonly byPurposeWeek: Array<{ purpose: string; calls: number }>;
  };
  readonly scrapecreators: { readonly week: number; readonly month: number; readonly byPurposeWeek: Array<{ purpose: string; credits: number }> };
  /** 14 derniers jours, du plus ancien au plus récent. */
  readonly days: Array<{ date: string; claude: number; credits: number }>;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Synthèse de la consommation. Pure par rapport à la base fournie, testée. */
export function usageSummary(db: DB = getDb(), now: Date = new Date()): UsageSummary {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const since = (days: number) => new Date(startOfDay.getTime() - (days - 1) * 86400_000).toISOString();
  const rows = db
    .prepare(`SELECT at, service, purpose, units, ok, detail FROM usage_events WHERE at >= ? ORDER BY at`)
    .all(since(30)) as unknown as Array<{ at: string; service: UsageService; purpose: string; units: number; ok: number; detail: string | null }>;
  const inRange = (days: number) => rows.filter((r) => r.at >= since(days));
  const sum = (list: typeof rows, service: UsageService) => list.filter((r) => r.service === service).reduce((s, r) => s + r.units, 0);
  const byPurpose = (list: typeof rows, service: UsageService) => {
    const m = new Map<string, number>();
    for (const r of list.filter((x) => x.service === service)) m.set(r.purpose, (m.get(r.purpose) ?? 0) + r.units);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const week = inRange(7);
  const tokensWeek = week
    .filter((r) => r.service === "claude" && r.detail)
    .reduce((s, r) => {
      const d = JSON.parse(r.detail!) as { inputTokens?: number; outputTokens?: number };
      return s + (d.inputTokens ?? 0) + (d.outputTokens ?? 0);
    }, 0);
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(startOfDay.getTime() - (13 - i) * 86400_000);
    const key = ymd(day);
    const list = rows.filter((r) => ymd(new Date(r.at)) === key);
    return { date: key, claude: sum(list, "claude"), credits: sum(list, "scrapecreators") };
  });
  return {
    claude: {
      today: sum(inRange(1), "claude"),
      week: sum(week, "claude"),
      month: sum(rows, "claude"),
      failedWeek: week.filter((r) => r.service === "claude" && !r.ok).length,
      tokensWeek,
      byPurposeWeek: byPurpose(week, "claude").map(([purpose, calls]) => ({ purpose, calls })),
    },
    scrapecreators: {
      week: sum(week, "scrapecreators"),
      month: sum(rows, "scrapecreators"),
      byPurposeWeek: byPurpose(week, "scrapecreators").map(([purpose, credits]) => ({ purpose, credits })),
    },
    days,
  };
}

/** Efface les événements de plus de `days` jours (le journal ne grossit pas sans fin). */
export function pruneUsage(days = 90, db?: DB, now: Date = new Date()): number {
  try {
    const before = new Date(now.getTime() - days * 86400_000).toISOString();
    return (db ?? getDb()).prepare(`DELETE FROM usage_events WHERE at < ?`).run(before).changes as number;
  } catch {
    return 0;
  }
}
