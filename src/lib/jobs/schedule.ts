import type { Frequency } from "../types";

export interface ScheduleSpec {
  readonly frequency: Frequency;
  readonly hour: number;
  readonly weekday: number;
}

/**
 * Prochaine échéance strictement après `from`, en heure locale de la machine.
 * Quotidien : chaque jour à `hour`h00. Hebdomadaire : chaque `weekday` à `hour`h00.
 */
export function nextRunAfter(from: Date, spec: ScheduleSpec): Date {
  const next = new Date(from.getTime());
  next.setHours(spec.hour, 0, 0, 0);
  if (spec.frequency === "daily") {
    if (next.getTime() <= from.getTime()) next.setDate(next.getDate() + 1);
    return next;
  }
  let delta = (spec.weekday - next.getDay() + 7) % 7;
  if (delta === 0 && next.getTime() <= from.getTime()) delta = 7;
  next.setDate(next.getDate() + delta);
  return next;
}

/**
 * Fenêtre de recherche d'une veille : l'intervalle entre deux briefs plus une marge
 * (week-end, run manqué parce que Newsa était fermé). Chercher sur 30 jours chaque
 * matin ramènerait surtout les mêmes histoires.
 */
const WATCH_WINDOW_DAYS: Readonly<Record<Frequency, number>> = { daily: 3, weekly: 10 };

export function watchWindowDays(frequency: Frequency): number {
  return WATCH_WINDOW_DAYS[frequency];
}

const WEEKDAYS =["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"] as const;

export function describeSchedule(spec: ScheduleSpec): string {
  const h = `${String(spec.hour).padStart(2, "0")}h`;
  return spec.frequency === "daily" ? `Chaque jour à ${h}` : `Chaque ${WEEKDAYS[spec.weekday] ?? "?"} à ${h}`;
}

export { WEEKDAYS };
