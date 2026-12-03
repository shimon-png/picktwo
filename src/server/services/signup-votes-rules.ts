/**
 * Votes per sign-up, cohorted by sign-up day (Shimon, Dec 3 2026): pure math, tested in tests/unit/signup-votes.test.ts.
 * A cohort = everyone who signed up (Brain sign-up rule) the same New York day. Day N = N days after that day; the cell
 * is the cohort's votes that day ÷ the people in the cohort. Day 0 counts only votes from the moment they signed up;
 * guest votes before signing up are their own "Before" column.
 */
import { addDays, daysBetween } from "./creators-rules";

/** One row per person with `n` null (counts them into their cohort), plus one per day with votes (`n` = -1 = before sign-up). */
export type SignupVoteRow = { who: string; day: string; n: number | null; votes: number };
export type SignupVoteCohort = {
  day: string;
  size: number;
  /** Guest votes before signing up. */
  before: number;
  /** Votes on day N (index N). null = that day hasn't happened yet. */
  votes: (number | null)[];
  /** Every vote from sign-up on, up to day maxN. */
  total: number;
};
export type SignupVotePoint = { n: number; votes: number; people: number; perSignup: number | null };

export function signupVoteCohorts(rows: SignupVoteRow[], today: string, maxN = 14): SignupVoteCohort[] {
  const people = new Map<string, string>();
  for (const r of rows) if (r.n == null && r.day <= today) people.set(r.who, r.day);
  const cohorts = new Map<string, SignupVoteCohort>();
  for (const day of people.values()) {
    let c = cohorts.get(day);
    if (!c) {
      const reach = Math.min(maxN, daysBetween(day, today));
      c = { day, size: 0, before: 0, votes: Array.from({ length: maxN + 1 }, (_, n) => (n <= reach ? 0 : null)), total: 0 };
      cohorts.set(day, c);
    }
    c.size++;
  }
  for (const r of rows) {
    if (r.n == null || !r.votes) continue;
    const c = cohorts.get(people.get(r.who) ?? "");
    if (!c) continue;
    if (r.n < 0) {
      c.before += r.votes;
      continue;
    }
    const v = c.votes[r.n];
    if (v == null) continue; // past maxN, or a day that hasn't happened (clock skew)
    c.votes[r.n] = v + r.votes;
    c.total += r.votes;
  }
  return [...cohorts.values()].sort((a, b) => b.day.localeCompare(a.day));
}

/** Average votes per sign-up on day N across cohorts whose day N is over (day 0 counts from the first full day), weighted by size. */
export function signupVoteCurve(cohorts: SignupVoteCohort[], today: string, maxN = 14): SignupVotePoint[] {
  return Array.from({ length: maxN + 1 }, (_, n) => {
    let votes = 0;
    let people = 0;
    for (const c of cohorts) {
      const v = c.votes[n];
      if (v == null || addDays(c.day, n) >= today) continue; // today isn't over yet
      votes += v;
      people += c.size;
    }
    return { n, votes, people, perSignup: people ? votes / people : null };
  });
}
