import { describe, expect, it } from "vitest";
import { earlyLine, freshArm, freshBoostPick, isFreshOn, parsePrediction, placeFresh, predictionLine } from "@/lib/fresh";

describe("fresh battles rules", () => {
  it("splits battles by slug, stable, about the holdout share", () => {
    expect(freshArm("abc", 0)).toBe("on");
    expect(freshArm("abc", 100)).toBe("holdout");
    expect(freshArm("abc", 20)).toBe(freshArm("abc", 20));
    const n = 4000;
    const held = Array.from({ length: n }, (_, i) => freshArm(`s${i}x`, 20)).filter((a) => a === "holdout").length;
    expect(held / n).toBeGreaterThan(0.17);
    expect(held / n).toBeLessThan(0.23);
    expect(isFreshOn({ fresh: { arm: "on" } })).toBe(true);
    expect(isFreshOn({ fresh: { arm: "holdout" } })).toBe(false);
    expect(isFreshOn({})).toBe(false);
  });

  it("writes the early-state line only under the target", () => {
    expect(earlyLine(0, 20)).toBe("Be the first to weigh in. Results usually settle around 20 votes.");
    expect(earlyLine(0, 20, true)).toBe("Your battle is live. Results usually settle around 20 votes.");
    expect(earlyLine(1, 20)).toBe("First vote in. Results usually settle around 20.");
    expect(earlyLine(3, 20)).toBe("First 3 votes in. Results usually settle around 20.");
    expect(earlyLine(20, 20)).toBeNull();
    expect(earlyLine(3, 0)).toBeNull();
  });

  it("names the side the AI expects to win", () => {
    expect(predictionLine({ a: 70 }, "Fair", "Not fair")).toBe("Pickbot guessed ~70% would pick Fair");
    expect(predictionLine({ a: 35 }, "Fair", "Not fair")).toBe("Pickbot guessed ~65% would pick Not fair");
    expect(predictionLine(null, "A", "B")).toBeNull();
  });

  it("reads the AI's answer safely", () => {
    expect(parsePrediction({ a: 72 })).toBe(72);
    expect(parsePrediction({ a: "64.6" })).toBe(65);
    expect(parsePrediction(0.3)).toBe(30);
    expect(parsePrediction({ a: 99 })).toBe(95);
    expect(parsePrediction({ a: 1 })).toBe(5);
    expect(parsePrediction({ a: 140 })).toBeNull();
    expect(parsePrediction("nope")).toBeNull();
    expect(parsePrediction({})).toBeNull();
  });

  it("boosts young real battles in the on group, fewest votes first", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    const ago = (min: number) => new Date(now.getTime() - min * 60_000);
    const c = [
      { id: "old", human: true, on: true, createdAt: ago(90), votes: 0 },
      { id: "hold", human: true, on: false, createdAt: ago(5), votes: 0 },
      { id: "seed", human: false, on: true, createdAt: ago(5), votes: 0 },
      { id: "full", human: true, on: true, createdAt: ago(5), votes: 10 },
      { id: "b", human: true, on: true, createdAt: ago(20), votes: 3 },
      { id: "a", human: true, on: true, createdAt: ago(30), votes: 1 },
      { id: "c", human: true, on: true, createdAt: ago(10), votes: 3 },
    ];
    expect(freshBoostPick(c, { now, hours: 1, maxVotes: 10, slots: 2 }).map((x) => x.id)).toEqual(["a", "c"]);
    expect(freshBoostPick(c, { now, hours: 1, maxVotes: 10, slots: 0 })).toEqual([]);
  });

  it("places boosted battles after the kept head", () => {
    expect(placeFresh(["f", "x", "y", "z"], ["z"], 1, 10)).toEqual(["f", "z", "x", "y"]);
    expect(placeFresh(["f", "x", "y"], ["n"], 1, 3)).toEqual(["f", "n", "x"]);
    expect(placeFresh(["x", "y"], [], 0, 5)).toEqual(["x", "y"]);
  });
});
