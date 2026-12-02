import { describe, expect, it } from "vitest";
import { baseRate, deckFirstRate, heroFirstRate, mixLanes, pickFirst, smoothRate } from "@/server/services/first-cards-rules";
import { heroFirstOrder } from "@/lib/deciding";

describe("baseRate", () => {
  it("is votes over views once there is enough data", () => {
    expect(baseRate([{ seen: 40, voted: 10 }, { seen: 60, voted: 20 }], 0.3)).toBeCloseTo(0.3);
    expect(baseRate([{ seen: 80, voted: 40 }, { seen: 20, voted: 0 }], 0.3)).toBeCloseTo(0.4);
  });
  it("falls back with little data and never counts more votes than views", () => {
    expect(baseRate([{ seen: 10, voted: 9 }], 0.3)).toBe(0.3);
    expect(baseRate([{ seen: 50, voted: 500 }], 0.3)).toBe(1);
  });
});

describe("smoothRate", () => {
  it("sits at the prior with no views and moves to the data with many", () => {
    expect(smoothRate(undefined, 0.3, 10)).toBeCloseTo(0.3);
    expect(smoothRate({ seen: 3, voted: 3 }, 0.3, 10)).toBeCloseTo((3 + 3) / 13);
    expect(smoothRate({ seen: 1000, voted: 800 }, 0.3, 10)).toBeGreaterThan(0.79);
  });
});

describe("deckFirstRate / heroFirstRate", () => {
  it("starts a battle people vote on more in general from a higher prior", () => {
    const a = { base: 0.3, avgGeneral: 0.8, k: 10 };
    expect(deckFirstRate(undefined, { ...a, general: 0.8 })).toBeCloseTo(0.3);
    expect(deckFirstRate(undefined, { ...a, general: 0.9 })).toBeGreaterThan(0.3);
    expect(deckFirstRate(undefined, { ...a, general: 0.4 })).toBeLessThan(0.3);
  });
  it("lets enough first-timer data win over the prior", () => {
    const a = { base: 0.3, avgGeneral: 0.8, general: 0.95, k: 10 };
    expect(deckFirstRate({ seen: 200, voted: 20 }, a)).toBeLessThan(0.15);
  });
  it("clamps the prior ratio and keeps the prior at most 1", () => {
    expect(deckFirstRate(undefined, { base: 0.5, avgGeneral: 0.1, general: 1, k: 10 })).toBeLessThanOrEqual(1);
    expect(deckFirstRate(undefined, { base: 0.3, avgGeneral: 0.8, general: 0, k: 10 })).toBeCloseTo(0.3 * 0.25);
  });
  it("scales the hero prior by the deck first-timer rate", () => {
    expect(heroFirstRate(undefined, { base: 0.1, deckRate: 0.6, deckBase: 0.3, k: 10 })).toBeCloseTo(0.2);
  });
});

describe("pickFirst", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g"].map((id, i) => ({ id, r: 1 - i / 10 }));
  const pick = (seed: string) => pickFirst(items, (x) => x.r, (x) => x.id, seed, 5, 3).map((x) => x.id);
  it("shows 3 of the top 5, never one below", () => {
    for (let i = 0; i < 50; i++) {
      const p = pick(`s${i}`);
      expect(p).toHaveLength(3);
      expect(new Set(p).size).toBe(3);
      for (const id of p) expect(["a", "b", "c", "d", "e"]).toContain(id);
    }
  });
  it("is stable for one seed and spreads over the whole pool across seeds", () => {
    expect(pick("x")).toEqual(pick("x"));
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) for (const id of pick(`v${i}`)) seen.add(id);
    expect([...seen].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("handles fewer items than the pool and off settings", () => {
    expect(pickFirst(items.slice(0, 2), (x) => x.r, (x) => x.id, "s", 5, 3)).toHaveLength(2);
    expect(pickFirst(items, (x) => x.r, (x) => x.id, "s", 5, 0)).toEqual([]);
  });
});

describe("mixLanes", () => {
  const real = Array.from({ length: 300 }, (_, i) => `r${i}`);
  const likely = Array.from({ length: 300 }, (_, i) => `l${i}`);
  it("keeps each lane's order and roughly the real share", () => {
    const out = mixLanes(real, likely, 0.67, "seed", 300);
    expect(out).toHaveLength(300);
    const r = out.filter((x) => x.startsWith("r"));
    expect(r).toEqual(real.slice(0, r.length));
    expect(r.length / 300).toBeGreaterThan(0.57);
    expect(r.length / 300).toBeLessThan(0.77);
  });
  it("fills from the other lane when one runs out", () => {
    expect(mixLanes(["r1"], ["l1", "l2", "l3"], 0.67, "s")).toHaveLength(4);
    expect(mixLanes([], ["l1", "l2"], 1, "s")).toEqual(["l1", "l2"]);
    expect(mixLanes(["r1", "r2"], [], 0, "s")).toEqual(["r1", "r2"]);
  });
  it("share 1 = real people's battles first (the old rule)", () => {
    expect(mixLanes(["r1", "r2"], ["l1"], 1, "s")).toEqual(["r1", "r2", "l1"]);
  });
});

describe("heroFirstOrder", () => {
  const feed = [
    { id: "s1", heroRate: 0.1 },
    { id: "s2", heroRate: 0.5 },
    { id: "s3", heroRate: 0.4 },
    { id: "h1", human: true, heroRate: 0.05, createdAt: "2026-12-01" },
    { id: "h2", human: true, heroRate: 0.45, createdAt: "2026-12-02" },
    { id: "s4", heroRate: 0.3 },
    { id: "s5", heroRate: 0.2 },
    { id: "mine", human: true, heroRate: 0.9, createdAt: "2026-12-02" },
  ];
  const o = { seed: "dev:2026-12-02", pool: 5, show: 3, realShare: 0.67 };
  it("opens with 3 of the top 5 (incl. real people's), leaves out your own, keeps everything once", () => {
    const out = heroFirstOrder(feed, new Set(["mine"]), o).map((b) => b.id);
    expect(out).not.toContain("mine");
    expect(new Set(out).size).toBe(7);
    for (const id of out.slice(0, 3)) expect(["s2", "h2", "s3", "s4", "s5"]).toContain(id);
  });
  it("after the first cards, real people's battles stay newest first and the rest go by rate", () => {
    const out = heroFirstOrder(feed, new Set(["mine"]), o).slice(3);
    const real = out.filter((b) => b.human).map((b) => b.createdAt);
    expect(real).toEqual([...real].sort().reverse());
    const seeds = out.filter((b) => !b.human).map((b) => b.heroRate!);
    expect(seeds).toEqual([...seeds].sort((a, b) => b - a));
  });
});
