import { config } from "../config";
import { loadTrendsConfig } from "../trends/config";
import { dashboardHeld, dashboardStore, holdDashboard, runningZone, runZone } from "./scheduler";
import { summarizeSnapshot } from "./summary";
import { dashboardView } from "./view";

/**
 * « Mon point du matin » : en un clic, le relevé de chaque zone du tableau puis son
 * brief rédigé. Lancé uniquement par l'utilisateur ; un seul à la fois.
 */

export interface MorningStep {
  readonly label: string;
  readonly state: "todo" | "active" | "done" | "failed";
}

interface MorningState {
  running: boolean;
  steps: MorningStep[];
  finishedAt: string | null;
}

const g = globalThis as unknown as { __newsaMorning?: MorningState };
const state = (): MorningState => (g.__newsaMorning ??= { running: false, steps: [], finishedAt: null });

export function morningStatus(): Readonly<MorningState> {
  return state();
}

/** Étapes du point du matin pour des zones données. Pure, testée. */
export function morningSteps(zones: ReadonlyArray<[string, string]>): MorningStep[] {
  return zones.flatMap(([, label]) => [
    { label: `Relevé ${label}`, state: "todo" as const },
    { label: `Brief ${label}`, state: "todo" as const },
  ]);
}

/** Lance le point du matin ; false s'il tourne déjà ou si un relevé est en cours. */
export function startMorning(): boolean {
  const s = state();
  if (s.running || runningZone() || dashboardHeld()) return false;
  const cfg = loadTrendsConfig();
  const zones = Object.keys(cfg.tableau.zones).map((z) => [z, cfg.zones[z] ?? z] as [string, string]);
  s.running = true;
  holdDashboard(true);
  s.finishedAt = null;
  s.steps = morningSteps(zones);
  const set = (i: number, st: MorningStep["state"]) => {
    s.steps = s.steps.map((step, j) => (j === i ? { ...step, state: st } : step));
  };
  void (async () => {
    try {
      for (const [i, [zone, label]] of zones.entries()) {
        set(i * 2, "active");
        await runZone(zone, { fromMorning: true });
        const view = dashboardView(zone, "tout");
        const fresh = view.snapshot && Date.now() - new Date(view.snapshot.createdAt).getTime() < 15 * 60_000;
        set(i * 2, fresh ? "done" : "failed");
        set(i * 2 + 1, "active");
        try {
          if (!view.snapshot || !fresh) throw new Error("pas de relevé");
          await summarizeSnapshot({ store: dashboardStore(), snapshotId: view.snapshot.id, zoneLabel: label, topics: view.topics, language: config().briefLanguage });
          set(i * 2 + 1, "done");
        } catch {
          set(i * 2 + 1, "failed");
        }
      }
    } finally {
      holdDashboard(false);
      s.running = false;
      s.finishedAt = new Date().toISOString();
    }
  })().catch((e) => console.error("[newsa] point du matin :", e));
  return true;
}
