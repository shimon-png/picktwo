import { describe, expect, it } from "vitest";
import { votesPerHour } from "@/server/services/votes-per-hour-rules";

describe("votes per hour since posting", () => {
  const rows = [
    // Day 1: battle a (10h old) got 4 votes in hour 0, 2 in hour 1; battle b (10h old) got no votes at all.
    { battle: "a", day: "2026-12-01", ageHours: 10, hour: -1, votes: 0 },
    { battle: "a", day: "2026-12-01", ageHours: 10, hour: 0, votes: 4 },
    { battle: "a", day: "2026-12-01", ageHours: 10, hour: 1, votes: 2 },
    { battle: "b", day: "2026-12-01", ageHours: 10, hour: -1, votes: 0 },
    // Day 2: battle c is 1.5 hours old, so only hour 0 is over.
    { battle: "c", day: "2026-12-02", ageHours: 1.5, hour: -1, votes: 0 },
    { battle: "c", day: "2026-12-02", ageHours: 1.5, hour: 0, votes: 3 },
    { battle: "c", day: "2026-12-02", ageHours: 1.5, hour: 1, votes: 5 },
  ];
  const lines = votesPerHour(rows, 3);

  it("one line per posting day, newest first, silent battles count as zero", () => {
    expect(lines.map((l) => l.day)).toEqual(["2026-12-02", "2026-12-01"]);
    const d1 = lines[1];
    expect(d1.battles).toBe(2);
    expect(d1.points[0]).toMatchObject({ h: 0, avg: 2, cum: 2, battles: 2 });
    expect(d1.points[1]).toMatchObject({ h: 1, avg: 1, cum: 3 });
    expect(d1.points[2]).toMatchObject({ avg: 0, cum: 3 });
  });

  it("only counts an hour once it's over", () => {
    const d2 = lines[0];
    expect(d2.points[0]).toMatchObject({ avg: 3, battles: 1 });
    expect(d2.points[1]).toMatchObject({ avg: null, cum: null, battles: 0 });
  });
});
