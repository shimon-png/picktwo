import { describe, expect, it } from "vitest";
import { heroOrder, pickDeciding } from "@/lib/deciding";

const seed = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `seed_${i}`, human: false }));
// real_0 is the newest
const real = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `real_${i}`, human: true, createdAt: `2026-12-01T0${9 - i}:00:00Z` }));

describe("pickDeciding", () => {
  it("puts the viewer's own battle first, then real people's newest first, then seeds", () => {
    const feed = [...seed(20), ...[...real(3)].reverse()];
    const items = pickDeciding([{ id: "mine", human: true }], feed);
    expect(items.map((b) => b.id)).toEqual(["mine", "real_0", "real_1", "real_2", "seed_0", "seed_1", "seed_2", "seed_3"]);
    expect(items[0].mine).toBe(true);
    expect(items[1].mine).toBeUndefined();
  });

  it("never repeats the viewer's own battle when the feed has it too", () => {
    const items = pickDeciding([real(3)[1]], [...real(3), ...seed(20)]);
    expect(items.filter((b) => b.id === "real_1")).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "real_1", mine: true });
  });

  it("shows every real battle even when the feed is thin, but no seeds", () => {
    expect(pickDeciding([], [...seed(5), ...real(2)]).map((b) => b.id)).toEqual(["real_0", "real_1"]);
  });

  it("falls back to one card when there is nothing real", () => {
    expect(pickDeciding([], seed(5)).map((b) => b.id)).toEqual(["seed_0"]);
    expect(pickDeciding([], [])).toEqual([]);
  });

  it("caps at 8", () => {
    const items = pickDeciding([], [...real(10), ...seed(20)]);
    expect(items).toHaveLength(8);
    expect(items.every((b) => b.human)).toBe(true);
  });
});

describe("heroOrder", () => {
  it("leads with real battles, newest first, then 3 real : 1 seed", () => {
    const out = heroOrder([...seed(3), ...[...real(7)].reverse()], new Set());
    expect(out.map((b) => b.id)).toEqual(["real_0", "real_1", "real_2", "seed_0", "real_3", "real_4", "real_5", "seed_1", "real_6", "seed_2"]);
  });

  it("is 75% real while real ones last", () => {
    const out = heroOrder([...real(30), ...seed(30)], new Set());
    const first40 = out.slice(0, 40);
    expect(first40.filter((b) => b.human)).toHaveLength(30);
  });

  it("keeps the viewer's own battle out and plays every battle once", () => {
    const feed = [...real(4), ...seed(6)];
    const out = heroOrder(feed, new Set(["real_0"]));
    expect(out.map((b) => b.id)).not.toContain("real_0");
    expect(new Set(out.map((b) => b.id)).size).toBe(9);
  });

  it("is all seeds when nobody real has posted", () => {
    expect(heroOrder(seed(4), new Set()).map((b) => b.id)).toEqual(["seed_0", "seed_1", "seed_2", "seed_3"]);
  });
});
