/**
 * Votes per hour since posting (Shimon, Dec 2 2026): pure math, tested in tests/unit/votes-per-hour.test.ts.
 * One line per posting day (New York): for each hour since posting, the average votes a real person's battle got
 * in that hour. A battle only counts toward an hour once that hour is over, so young battles don't drag it down.
 */
export type BattleHourRow = { battle: string; day: string; ageHours: number; hour: number; votes: number };
export type HourPoint = { h: number; avg: number | null; cum: number | null; battles: number };
export type DayLine = { day: string; battles: number; points: HourPoint[] };

/** `rows` = one row per battle × hour with votes, plus one row per battle with hour -1 (so silent battles count). */
export function votesPerHour(rows: BattleHourRow[], maxH: number): DayLine[] {
  const battles = new Map<string, { day: string; age: number; byHour: Map<number, number> }>();
  for (const r of rows) {
    const b = battles.get(r.battle) ?? { day: r.day, age: r.ageHours, byHour: new Map<number, number>() };
    if (r.hour >= 0) b.byHour.set(r.hour, (b.byHour.get(r.hour) ?? 0) + r.votes);
    battles.set(r.battle, b);
  }
  const days = new Map<string, { age: number; byHour: Map<number, number> }[]>();
  for (const b of battles.values()) days.set(b.day, [...(days.get(b.day) ?? []), b]);
  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, list]) => {
      let cumSum = 0;
      const points: HourPoint[] = [];
      for (let h = 0; h < maxH; h++) {
        // Battles whose hour h is over.
        const done = list.filter((b) => b.age >= h + 1);
        if (!done.length) {
          points.push({ h, avg: null, cum: null, battles: 0 });
          continue;
        }
        const avg = done.reduce((s, b) => s + (b.byHour.get(h) ?? 0), 0) / done.length;
        // Running total = average of each finished battle's votes up to and including hour h.
        cumSum = done.reduce((s, b) => {
          let t = 0;
          for (let k = 0; k <= h; k++) t += b.byHour.get(k) ?? 0;
          return s + t;
        }, 0);
        points.push({ h, avg, cum: cumSum / done.length, battles: done.length });
      }
      return { day, battles: list.length, points };
    });
}
