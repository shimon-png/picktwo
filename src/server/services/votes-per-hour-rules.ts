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

/**
 * Light centred rolling average for the chart only (Alex, Dec 3 2026: the hourly lines were too jagged to read). Each
 * hour becomes the mean of the non-empty hours within `half` on either side; empty hours stay empty. Table numbers
 * stay raw.
 */
export function rollingAvg(values: (number | null)[], half = 1): (number | null)[] {
  return values.map((v, i) => {
    if (v == null) return null;
    let sum = 0, n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j++) {
      const w = values[j];
      if (w != null) { sum += w; n++; }
    }
    return sum / n;
  });
}

/**
 * SVG path through points as a smooth monotone cubic curve (Fritsch–Carlson): bends gently but never overshoots, so a
 * line never dips below zero or above its real peak. A gap (null) breaks the line.
 */
export function smoothPath(pts: ({ x: number; y: number } | null)[]): string {
  const runs: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  for (const p of pts) {
    if (p) cur.push(p);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  const f = (n: number) => n.toFixed(1);
  return runs
    .map((r) => {
      if (r.length === 1) return `M${f(r[0].x)} ${f(r[0].y)}h0.1`;
      const n = r.length;
      const d = r.slice(1).map((p, i) => (p.y - r[i].y) / (p.x - r[i].x));
      const m = r.map((_, i) => {
        if (i === 0) return d[0];
        if (i === n - 1) return d[n - 2];
        return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]); // harmonic mean (even spacing)
      });
      let s = `M${f(r[0].x)} ${f(r[0].y)}`;
      for (let i = 0; i < n - 1; i++) {
        const dx = (r[i + 1].x - r[i].x) / 3;
        s += `C${f(r[i].x + dx)} ${f(r[i].y + m[i] * dx)} ${f(r[i + 1].x - dx)} ${f(r[i + 1].y - m[i + 1] * dx)} ${f(r[i + 1].x)} ${f(r[i + 1].y)}`;
      }
      return s;
    })
    .join("");
}
