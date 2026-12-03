import { describe, expect, it } from "vitest";
import { armStats, freshResults, type FreshBattleRow } from "@/server/services/fresh-stats-rules";

const row = (o: Partial<FreshBattleRow>): FreshBattleRow => ({ id: "x", arm: "on", day: "2026-12-03", ageMin: 2000, v10: 0, v60: 0, v24h: 0, firstMin: null, posterBack: null, pred: null, votesA: 0, votesB: 0, ...o });

describe("fresh battles results", () => {
  it("counts a window only once it's over", () => {
    const s = armStats([
      row({ v10: 2, v60: 5, v24h: 9, firstMin: 3, posterBack: true }),
      row({ ageMin: 30, v10: 1, v60: 1, firstMin: 12 }), // in 10-min window only
      row({ ageMin: 5, v10: 1, firstMin: 1 }), // too young for anything
    ]);
    expect(s.battles).toBe(3);
    expect([s.n10, s.votes10, s.first10]).toEqual([2, 3, 1]);
    expect([s.n60, s.votes60, s.list60]).toEqual([1, 5, [5]]);
    expect([s.n24, s.votes24]).toEqual([1, 9]);
    expect(s.medianFirst).toBe(3);
    expect([s.posterKnown, s.posterBack]).toEqual([1, 1]);
  });

  it("splits by day and group and scores the AI guess", () => {
    const r = freshResults([
      row({ day: "2026-12-03", v60: 6, pred: 70, votesA: 15, votesB: 5 }),
      row({ day: "2026-12-04", v60: 4 }),
      row({ day: "2026-12-03", arm: "holdout", v60: 1 }),
    ]);
    expect(r.daily.map((d) => d.day)).toEqual(["2026-12-04", "2026-12-03"]);
    expect(r.daily[1].holdout.votes60).toBe(1);
    expect(r.total.on.votes60).toBe(10);
    expect(r.prediction).toEqual({ judged: 1, miss: 5 });
  });
});
