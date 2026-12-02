import { db } from "../db";
import { loadTrendsConfig } from "../trends/config";
import { runSnapshot } from "./snapshot";
import { createDashboardStore, type DashboardStore } from "./store";

/**
 * Relevés automatiques du tableau de bord, tant que Newsa tourne : chaque zone est
 * relevée quand son dernier relevé date de plus de `intervalle_heures`. Un relevé à
 * la fois, pour ne pas solliciter Claude et les sources en rafale.
 */

const TICK_MS = 60_000;

interface DashboardState {
  readonly store: DashboardStore;
  running: string | null;
  /** Le point du matin enchaîne les zones : personne d'autre ne relève entre deux. */
  held: boolean;
  timer?: NodeJS.Timeout;
}

const g = globalThis as unknown as { __newsaDashboard?: DashboardState };

export function dashboardStore(): DashboardStore {
  return (g.__newsaDashboard ??= { store: createDashboardStore(db()), running: null, held: false }).store;
}

function state(): DashboardState {
  dashboardStore();
  return g.__newsaDashboard!;
}

/** Zone en cours de relevé, ou null. */
export function runningZone(): string | null {
  return state().running;
}

/** La zone a-t-elle besoin d'un relevé ? Pure, testée. */
export function isDue(lastCreatedAt: string | null, intervalHours: number, now: Date = new Date()): boolean {
  if (intervalHours <= 0) return false;
  if (!lastCreatedAt) return true;
  return now.getTime() - new Date(lastCreatedAt).getTime() >= intervalHours * 3600_000;
}

/** Réserve (ou libère) les relevés pour le point du matin. */
export function holdDashboard(held: boolean): void {
  state().held = held;
}

/** Relevés réservés par le point du matin ? */
export function dashboardHeld(): boolean {
  return state().held;
}

/**
 * Relève une zone et attend la fin (sans effet si un relevé tourne déjà, ou si le
 * point du matin a réservé les relevés et que l'appel ne vient pas de lui). Ne lève jamais.
 */
export async function runZone(zone: string, opts: { fromMorning?: boolean } = {}): Promise<void> {
  const s = state();
  if (s.running || (s.held && !opts.fromMorning)) return;
  s.running = zone;
  try {
    await runSnapshot(s.store, zone);
  } catch (e) {
    console.error(`[newsa] relevé ${zone} :`, e);
  } finally {
    s.running = null;
  }
}

async function tick(): Promise<void> {
  const s = state();
  if (s.running || s.held) return;
  let cfg;
  try {
    cfg = loadTrendsConfig().tableau;
  } catch (e) {
    console.error("[newsa] tableau :", e);
    return;
  }
  for (const zone of Object.keys(cfg.zones)) {
    if (isDue(s.store.lastAny(zone)?.createdAt ?? null, cfg.intervalle_heures)) await runZone(zone);
  }
}

/** Démarre les relevés automatiques (une seule fois par processus). */
export function startDashboard(): void {
  const s = state();
  if (s.timer) return;
  const interrupted = s.store.failInterrupted();
  if (interrupted) console.info(`[newsa] ${interrupted} relevé(s) interrompu(s)`);
  // Les relevés automatiques n'existent que si intervalle_heures > 0 (par défaut : au clic seulement).
  s.timer = setInterval(() => void tick(), TICK_MS);
  s.timer.unref();
}

/** « Actualiser » : relève la zone maintenant, sauf si un relevé tourne déjà. */
export function refreshZone(zone: string): boolean {
  const s = state();
  if (s.running || s.held) return false;
  void runZone(zone);
  return true;
}
