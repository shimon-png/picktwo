import { describe, expect, it } from "vitest";
import { retentionCohorts, retentionCurve } from "@/server/services/retention-rules";
import type { DayRow } from "@/server/services/creators-rules";

const row = (who: string, day: string, o: Partial<DayRow> = {}): DayRow => ({ who, day, votes: 0, active: true, posts: 0, asks: 0, questions: 0, ...o });

describe("retention cohorts", () => {
  const today = "2026-12-05";
  const rows = [
    // Creator: first day Dec 1 (visit), posts Dec 2, back Dec 3.
    row("c1", "2026-12-01"),
    row("c1", "2026-12-02", { posts: 1 }),
    row("c1", "2026-12-03"),
    // Everyone else: two people starting Dec 1; one back on Dec 2.
    row("o1", "2026-12-01", { votes: 3 }),
    row("o1", "2026-12-02", { votes: 1 }),
    row("o2", "2026-12-01", { votes: 1 }),
    // A row with no use at all doesn't start a cohort.
    row("x", "2026-12-02", { active: false }),
    // Started today: day 1 hasn't happened.
    row("o3", "2026-12-05"),
  ];
  const cohorts = retentionCohorts(rows, today, 5);

  it("groups by first day used and creator vs everyone else", () => {
    const c = cohorts.find((x) => x.day === "2026-12-01" && x.segment === "creators")!;
    expect(c.size).toBe(1);
    expect(c.active).toEqual([1, 1, 1, 0, 0, null]);
    const o = cohorts.find((x) => x.day === "2026-12-01" && x.segment === "others")!;
    expect(o.size).toBe(2);
    expect(o.active).toEqual([2, 1, 0, 0, 0, null]);
    expect(cohorts.some((x) => x.day === "2026-12-02")).toBe(false);
    const t = cohorts.find((x) => x.day === today)!;
    expect(t.active).toEqual([1, null, null, null, null, null]);
  });

  it("is newest first", () => {
    expect(cohorts[0].day).toBe(today);
  });

  it("averages complete days only (today isn't over)", () => {
    const others = retentionCurve(cohorts, "others", today, 5);
    expect(others[0]).toMatchObject({ people: 3, retained: 3, pct: 1 });
    expect(others[1]).toMatchObject({ people: 2, retained: 1, pct: 0.5 });
    // Dec 1 + 4 = today: not counted yet.
    expect(others[4]).toMatchObject({ people: 0, pct: null });
    const creators = retentionCurve(cohorts, "creators", today, 5);
    expect(creators[2]).toMatchObject({ people: 1, retained: 1, pct: 1 });
  });

  it("signed up is its own line; someone who posted and signed up counts in both; everyone else = neither", () => {
    const c = retentionCohorts(rows, today, 5, new Set(["c1", "o1"]));
    const dec1 = c.filter((x) => x.day === "2026-12-01");
    expect(dec1.map((x) => x.segment)).toEqual(["creators", "signedUp", "others"]);
    expect(dec1.find((x) => x.segment === "creators")!.size).toBe(1);
    expect(dec1.find((x) => x.segment === "signedUp")!.size).toBe(2); // c1 (also a creator) + o1
    expect(dec1.find((x) => x.segment === "others")!.size).toBe(1); // o2 only
    expect(retentionCurve(c, "signedUp", today, 5)[1]).toMatchObject({ people: 2, retained: 2, pct: 1 });
  });
});
