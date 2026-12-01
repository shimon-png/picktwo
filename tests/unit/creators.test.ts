import { describe, expect, it } from "vitest";
import { addDays, creatorDays, longestRun, people, personStats, summarize, trend, type DayRow } from "@/server/services/creators-rules";

const row = (who: string, day: string, o: Partial<DayRow> = {}): DayRow => ({ who, day, votes: 0, active: true, posts: 0, asks: 0, questions: 0, ...o });
const TODAY = "2026-12-01";

describe("creators rules", () => {
  it("day helpers", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(longestRun(["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-25", "2026-11-26"])).toBe(3);
    expect(longestRun([])).toBe(0);
  });

  it("a poster who comes back day after day and posts again", () => {
    const p = personStats(
      "u1",
      [
        row("u1", "2026-11-25", { votes: 10 }), // voted before posting: not the start day
        row("u1", "2026-11-26", { votes: 5, posts: 1 }),
        row("u1", "2026-11-27", { votes: 8 }),
        row("u1", "2026-11-28", { votes: 4, posts: 2 }),
        row("u1", "2026-11-30", { votes: 6 }),
      ],
      TODAY,
    )!;
    expect(p.creator).toBe(true);
    expect(p.startDay).toBe("2026-11-26");
    expect(p.how).toBe("posted");
    expect(p.posts).toBe(3);
    expect(p.postsLater).toBe(2);
    expect(p.postDays).toBe(2);
    expect(p.backDays).toBe(3);
    expect(p.nextDay).toBe(true);
    expect(p.longestRun).toBe(3);
    expect(p.votesStartDay).toBe(5);
    expect(p.votesAfter).toBe(18);
    expect(p.votesPerBackDay).toBe(6);
    expect(p.votesLast7).toBe(33); // Nov 25 – Dec 1
    expect(p.lastDay).toBe("2026-11-30");
  });

  it("Pickbot + post = both; the earlier one is the start; follow-ups aren't questions", () => {
    const p = personStats("u2", [row("u2", "2026-11-29", { asks: 3, questions: 1 }), row("u2", "2026-11-30", { posts: 1 })], TODAY)!;
    expect(p.how).toBe("both");
    expect(p.startDay).toBe("2026-11-29");
    expect(p.questions).toBe(1);
    expect(p.asks).toBe(3);
  });

  it("a voter starts on their first vote; a creator who started today has no next-day answer yet", () => {
    const v = personStats("g1", [row("g1", "2026-11-28"), row("g1", "2026-11-29", { votes: 3 })], TODAY)!;
    expect(v.creator).toBe(false);
    expect(v.startDay).toBe("2026-11-29");
    expect(v.nextDay).toBe(false);
    expect(personStats("u3", [row("u3", TODAY, { posts: 1 })], TODAY)!.nextDay).toBeNull();
    expect(personStats("x", [row("x", "2026-11-29")], TODAY)).toBeNull(); // only visited: not counted
  });

  it("summaries, trend and creator days", () => {
    const rows = [
      row("a", "2026-11-29", { posts: 1, votes: 2 }),
      row("a", "2026-11-30", { votes: 4 }),
      row("b", "2026-11-28", { votes: 3 }),
      row("b", "2026-11-30", { asks: 1, questions: 1, votes: 1 }),
      row("c", "2026-11-30", { votes: 9 }),
    ];
    const ps = people(rows, TODAY);
    const creators = summarize(ps.filter((p) => p.creator));
    expect(creators.people).toBe(2);
    expect(creators.nextDayEligible).toBe(2);
    expect(creators.nextDay).toBe(1);
    expect(creators.votesPerBackDay).toBe(4);
    const days = creatorDays(rows, ps);
    // b's Nov 28 vote was before b became a creator, so it doesn't count.
    expect(days.map((d) => d.day)).toEqual(["2026-11-30", "2026-11-29"]);
    expect(days[0]).toMatchObject({ active: 2, newCreators: 1, votes: 5, questions: 1 });
    expect(days[1]).toMatchObject({ active: 1, newCreators: 1, votes: 2, posts: 1 });
    expect(trend(12, 10)).toBe("up");
    expect(trend(8, 10)).toBe("down");
    expect(trend(10, 10)).toBe("flat");
    expect(trend(3, 0)).toBe("new");
  });
});
