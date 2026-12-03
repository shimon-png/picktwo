import { describe, expect, it } from "vitest";
import { signupVoteCohorts, signupVoteCurve, type SignupVoteRow } from "@/server/services/signup-votes-rules";

const person = (who: string, day: string): SignupVoteRow => ({ who, day, n: null, votes: 0 });
const votes = (who: string, day: string, n: number, v: number): SignupVoteRow => ({ who, day, n, votes: v });

describe("votes per sign-up by sign-up day", () => {
  const today = "2026-12-05";
  const rows = [
    person("a", "2026-12-01"),
    votes("a", "2026-12-01", -1, 7), // guest votes before signing up
    votes("a", "2026-12-01", 0, 4),
    votes("a", "2026-12-01", 2, 2),
    person("b", "2026-12-01"),
    votes("b", "2026-12-01", 0, 2),
    votes("b", "2026-12-01", 9, 5), // past maxN: ignored
    person("c", "2026-12-04"),
    votes("c", "2026-12-04", 1, 3), // today so far
    votes("ghost", "2026-12-04", 0, 9), // no person row: ignored
  ];
  const cohorts = signupVoteCohorts(rows, today, 5);

  it("groups sign-ups by day and sums votes per day after", () => {
    expect(cohorts.map((c) => c.day)).toEqual(["2026-12-04", "2026-12-01"]);
    const d1 = cohorts[1];
    expect(d1.size).toBe(2);
    expect(d1.before).toBe(7);
    expect(d1.votes).toEqual([6, 0, 2, 0, 0, null]);
    expect(d1.total).toBe(8);
    expect(cohorts[0].votes).toEqual([0, 3, null, null, null, null]);
  });

  it("averages finished days only, weighted by sign-ups", () => {
    const curve = signupVoteCurve(cohorts, today, 5);
    expect(curve[0]).toEqual({ n: 0, votes: 6, people: 3, perSignup: 2 });
    expect(curve[1]).toEqual({ n: 1, votes: 0, people: 2, perSignup: 0 }); // Dec 4's day 1 is today
    expect(curve[5].perSignup).toBeNull();
  });
});
