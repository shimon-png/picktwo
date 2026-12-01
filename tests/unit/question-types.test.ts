import { describe, expect, it } from "vitest";
import { summarizeQtypes } from "@/server/services/question-types-rules";

describe("summarizeQtypes", () => {
  it("counts asks per type, shares, recent shares, avg votes and top themes; untagged kept apart", () => {
    const s = summarizeQtypes([
      { qtype: "verdict", theme: "couples", recent: true, votes: 10 },
      { qtype: "verdict", theme: "couples", recent: false, votes: 20 },
      { qtype: "verdict", theme: "family_parenting", recent: true, votes: 0 },
      { qtype: "taste", theme: "fashion_beauty", recent: false, votes: 4 },
      { qtype: null, theme: null, recent: true, votes: 1 },
      { qtype: "nonsense", theme: "x", recent: true, votes: 1 },
    ]);
    expect(s.total).toBe(4);
    expect(s.untagged).toBe(2);
    expect(s.recentTotal).toBe(2);
    expect(s.lines.map((l) => l.qtype)).toEqual(["verdict", "taste"]);
    const v = s.lines[0];
    expect(v.asks).toBe(3);
    expect(v.share).toBeCloseTo(0.75);
    expect(v.recentShare).toBe(1);
    expect(v.avgVotes).toBe(10);
    expect(v.topThemes[0]).toEqual({ theme: "couples", asks: 2 });
  });
  it("handles no asks", () => {
    expect(summarizeQtypes([])).toEqual({ lines: [], total: 0, recentTotal: 0, untagged: 0 });
  });
});
