import { relativeTime } from "../format";

/** Cycle de vie d'un sujet d'après sa présence dans les relevés de la zone (ancien → récent). Pure, testée. */
export function lifecycle(timeline: ReadonlyArray<{ at: string; topic: unknown }>, now: Date = new Date()): { ended: boolean; label: string } {
  let absent = 0;
  for (let i = timeline.length - 1; i >= 0 && !timeline[i]!.topic; i--) absent++;
  if (!absent) return { ended: false, label: "Actif" };
  const lastSeen = timeline[timeline.length - 1 - absent];
  const s = absent > 1 ? "s" : "";
  return {
    ended: true,
    label: `Terminé : absent des ${absent} dernier${s} relevé${s}${lastSeen ? ` (dernière apparition ${relativeTime(lastSeen.at, now)})` : ""}`,
  };
}
