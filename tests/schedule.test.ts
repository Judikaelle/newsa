import { describe, expect, it } from "vitest";
import { describeSchedule, nextRunAfter, watchWindowDays } from "@/lib/jobs/schedule";

describe("watchWindowDays", () => {
  it("couvre l'intervalle entre deux briefs, avec une marge", () => {
    expect(watchWindowDays("daily")).toBe(3);
    expect(watchWindowDays("weekly")).toBe(10);
  });
});

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

describe("nextRunAfter", () => {
  it("quotidien : plus tard le même jour si l'heure n'est pas passée", () => {
    expect(nextRunAfter(at(2026, 12, 1, 6), { frequency: "daily", hour: 8, weekday: 0 })).toEqual(at(2026, 12, 1, 8));
  });
  it("quotidien : le lendemain si l'heure est passée ou atteinte", () => {
    expect(nextRunAfter(at(2026, 12, 1, 8), { frequency: "daily", hour: 8, weekday: 0 })).toEqual(at(2026, 12, 2, 8));
    expect(nextRunAfter(at(2026, 12, 31, 9), { frequency: "daily", hour: 8, weekday: 0 })).toEqual(at(2027, 1, 1, 8));
  });
  it("hebdomadaire : prochain jour ciblé", () => {
    // 1er déc. 2026 = mardi (2) ; lundi = 1
    expect(nextRunAfter(at(2026, 12, 1, 10), { frequency: "weekly", hour: 9, weekday: 1 })).toEqual(at(2026, 12, 7, 9));
  });
  it("hebdomadaire : même jour si l'heure n'est pas passée, sinon semaine suivante", () => {
    expect(nextRunAfter(at(2026, 12, 1, 7), { frequency: "weekly", hour: 9, weekday: 2 })).toEqual(at(2026, 12, 1, 9));
    expect(nextRunAfter(at(2026, 12, 1, 9), { frequency: "weekly", hour: 9, weekday: 2 })).toEqual(at(2026, 12, 8, 9));
  });
  it("décrit la planification en français", () => {
    expect(describeSchedule({ frequency: "daily", hour: 7, weekday: 0 })).toBe("Chaque jour à 07h");
    expect(describeSchedule({ frequency: "weekly", hour: 18, weekday: 5 })).toBe("Chaque vendredi à 18h");
  });
});
