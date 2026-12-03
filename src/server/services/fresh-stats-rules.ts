/**
 * Fresh battles test results (Shimon, Dec 3 2026): pure math, tested in tests/unit/fresh-stats.test.ts.
 * One row per real person's battle stamped with a group (lib/fresh.ts). A number only counts a battle once its window
 * is over (10 minutes, 1 hour, 24 hours after posting; the poster's next New York day finished), so young battles
 * never drag the averages down.
 */
import type { FreshArm } from "@/lib/fresh";
import { meansP, twoProportionP } from "./gate-test-rules";

export type FreshBattleRow = {
  id: string;
  arm: FreshArm;
  /** New York day it was posted. */
  day: string;
  /** Minutes since posting. */
  ageMin: number;
  v10: number;
  v60: number;
  v24h: number;
  /** Minutes from posting to the first real vote; null = none yet. */
  firstMin: number | null;
  /** The poster used the app the next New York day; null = that day isn't over yet. */
  posterBack: boolean | null;
  /** AI guess for A (on group only) and the real split now. */
  pred: number | null;
  votesA: number;
  votesB: number;
};

export type FreshArmStats = {
  battles: number;
  /** Battles old enough for each window, and the votes they got in it. */
  n10: number;
  votes10: number;
  n60: number;
  votes60: number;
  n24: number;
  votes24: number;
  /** Of `n10`: battles with a first vote inside 10 minutes. */
  first10: number;
  /** Median minutes to the first vote, among battles that have one. */
  medianFirst: number | null;
  posterKnown: number;
  posterBack: number;
  list60: number[];
};

const empty = (): FreshArmStats => ({ battles: 0, n10: 0, votes10: 0, n60: 0, votes60: 0, n24: 0, votes24: 0, first10: 0, medianFirst: null, posterKnown: 0, posterBack: 0, list60: [] });

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function armStats(rows: FreshBattleRow[]): FreshArmStats {
  const s = empty();
  const firsts: number[] = [];
  for (const r of rows) {
    s.battles++;
    if (r.ageMin >= 10) {
      s.n10++;
      s.votes10 += r.v10;
      if (r.firstMin != null && r.firstMin < 10) s.first10++;
    }
    if (r.ageMin >= 60) {
      s.n60++;
      s.votes60 += r.v60;
      s.list60.push(r.v60);
    }
    if (r.ageMin >= 1440) {
      s.n24++;
      s.votes24 += r.v24h;
    }
    if (r.firstMin != null) firsts.push(r.firstMin);
    if (r.posterBack != null) {
      s.posterKnown++;
      if (r.posterBack) s.posterBack++;
    }
  }
  s.medianFirst = median(firsts);
  return s;
}

export const avg = (votes: number, n: number) => (n ? votes / n : null);

/** Per posting day (newest first) × group, the whole-test totals, and p-values (boost vs holdout). */
export function freshResults(rows: FreshBattleRow[]) {
  const days = [...new Set(rows.map((r) => r.day))].sort().reverse();
  const by = (arm: FreshArm, day?: string) => armStats(rows.filter((r) => r.arm === arm && (!day || r.day === day)));
  const on = by("on");
  const holdout = by("holdout");
  // How close the AI guess was: battles in the "on" group with a guess and 20+ votes, average miss in points.
  const judged = rows.filter((r) => r.arm === "on" && r.pred != null && r.votesA + r.votesB >= 20);
  const miss = judged.length ? judged.reduce((t, r) => t + Math.abs((100 * r.votesA) / (r.votesA + r.votesB) - (r.pred as number)), 0) / judged.length : null;
  return {
    total: { on, holdout },
    daily: days.map((day) => ({ day, on: by("on", day), holdout: by("holdout", day) })),
    p: {
      votes60: meansP(holdout.list60, on.list60),
      first10: twoProportionP(holdout.first10, holdout.n10, on.first10, on.n10),
      posterBack: twoProportionP(holdout.posterBack, holdout.posterKnown, on.posterBack, on.posterKnown),
    },
    prediction: { judged: judged.length, miss },
  };
}
export type FreshResults = ReturnType<typeof freshResults>;
