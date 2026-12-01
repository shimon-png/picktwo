/**
 * Creators cohort (Alex, Dec 1 2026), pure: people who posted a real battle or asked Pickbot are the ones who will
 * kick-start the ecosystem, so track whether they come back day after day, whether their voting goes up or down,
 * and whether they post again. Compared with everyone else who voted (start = their first vote). Input is one row
 * per person × New York day; the SQL lives in services/creators.ts. Tested in tests/unit/creators.test.ts.
 */
export type DayRow = { who: string; day: string; votes: number; active: boolean; posts: number; asks: number; questions: number };

export type Person = {
  who: string;
  creator: boolean;
  /** First New York day they posted a battle or asked Pickbot (creators), else their first vote day. */
  startDay: string;
  how: "posted" | "pickbot" | "both" | "voter";
  posts: number;
  /** Battles posted on a later day than the first one. */
  postsLater: number;
  postDays: number;
  questions: number;
  asks: number;
  /** Distinct days active (visited, voted, posted or asked) after the start day. */
  backDays: number;
  /** Came back the day after the start day; null when the start day is today, so the next day isn't here yet. */
  nextDay: boolean | null;
  /** Longest run of consecutive active days from the start day on. */
  longestRun: number;
  votesStartDay: number;
  votesAfter: number;
  /** Votes per active day after the start day (null when they never came back). */
  votesPerBackDay: number | null;
  votesLast7: number;
  votesPrev7: number;
  lastDay: string;
};

const DAY = 86400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** Longest run of consecutive days in a sorted, distinct list. */
export function longestRun(days: string[]): number {
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** One person's numbers from their day rows. `today` = the current New York day (YYYY-MM-DD). */
export function personStats(who: string, rows: DayRow[], today: string): Person | null {
  const days = [...rows].sort((a, b) => a.day.localeCompare(b.day));
  const postDay = days.find((r) => r.posts > 0)?.day;
  const askDay = days.find((r) => r.asks > 0)?.day;
  const voteDay = days.find((r) => r.votes > 0)?.day;
  const creator = !!(postDay || askDay);
  const startDay = creator ? [postDay, askDay].filter((d): d is string => !!d).sort()[0] : voteDay;
  if (!startDay) return null;
  const how = postDay && askDay ? "both" : postDay ? "posted" : askDay ? "pickbot" : "voter";
  const activeDays = days.filter((r) => r.active || r.votes > 0 || r.posts > 0 || r.asks > 0).map((r) => r.day);
  const fromStart = activeDays.filter((d) => d >= startDay);
  const after = days.filter((r) => r.day > startDay);
  const backDays = fromStart.filter((d) => d > startDay).length;
  const votesAfter = after.reduce((s, r) => s + r.votes, 0);
  const sum = (from: string, to: string) => days.filter((r) => r.day >= from && r.day <= to).reduce((s, r) => s + r.votes, 0);
  const firstPostDay = postDay;
  return {
    who,
    creator,
    startDay,
    how,
    posts: days.reduce((s, r) => s + r.posts, 0),
    postsLater: firstPostDay ? days.filter((r) => r.day > firstPostDay).reduce((s, r) => s + r.posts, 0) : 0,
    postDays: days.filter((r) => r.posts > 0).length,
    questions: days.reduce((s, r) => s + r.questions, 0),
    asks: days.reduce((s, r) => s + r.asks, 0),
    backDays,
    nextDay: startDay >= today ? null : activeDays.includes(addDays(startDay, 1)),
    longestRun: longestRun(fromStart),
    votesStartDay: days.find((r) => r.day === startDay)?.votes ?? 0,
    votesAfter,
    votesPerBackDay: backDays ? votesAfter / backDays : null,
    votesLast7: sum(addDays(today, -6), today),
    votesPrev7: sum(addDays(today, -13), addDays(today, -7)),
    lastDay: activeDays[activeDays.length - 1] ?? startDay,
  };
}

export function people(rows: DayRow[], today: string): Person[] {
  const by = new Map<string, DayRow[]>();
  for (const r of rows) by.set(r.who, [...(by.get(r.who) ?? []), r]);
  return [...by].map(([who, rs]) => personStats(who, rs, today)).filter((p): p is Person => !!p);
}

export type GroupSummary = {
  people: number;
  /** People whose start day has ended (the only ones who could have come back the next day). */
  nextDayEligible: number;
  nextDay: number;
  /** Came back on at least one later day. */
  cameBack: number;
  avgBackDays: number;
  /** All votes after the start day ÷ all active days after it (people who came back). */
  votesPerBackDay: number | null;
  votesLast7: number;
  votesPrev7: number;
};

export function summarize(ps: Person[]): GroupSummary {
  const eligible = ps.filter((p) => p.nextDay !== null);
  const back = ps.reduce((s, p) => s + p.backDays, 0);
  const votesAfter = ps.reduce((s, p) => s + p.votesAfter, 0);
  return {
    people: ps.length,
    nextDayEligible: eligible.length,
    nextDay: eligible.filter((p) => p.nextDay).length,
    cameBack: ps.filter((p) => p.backDays > 0).length,
    avgBackDays: ps.length ? back / ps.length : 0,
    votesPerBackDay: back ? votesAfter / back : null,
    votesLast7: ps.reduce((s, p) => s + p.votesLast7, 0),
    votesPrev7: ps.reduce((s, p) => s + p.votesPrev7, 0),
  };
}

/** Up / down / flat for a this-week vs last-week pair (±10% counts as flat). */
export function trend(now: number, prev: number): "up" | "down" | "flat" | "new" {
  if (!prev) return now ? "new" : "flat";
  const r = now / prev;
  return r >= 1.1 ? "up" : r <= 0.9 ? "down" : "flat";
}

export type CreatorDay = { day: string; active: number; newCreators: number; votes: number; posts: number; questions: number; asks: number };

/** Day by day for creators only: from the day each became a creator on (before that they were ordinary voters). */
export function creatorDays(rows: DayRow[], ps: Person[]): CreatorDay[] {
  const start = new Map(ps.filter((p) => p.creator).map((p) => [p.who, p.startDay]));
  const out = new Map<string, CreatorDay>();
  const get = (day: string) => out.get(day) ?? out.set(day, { day, active: 0, newCreators: 0, votes: 0, posts: 0, questions: 0, asks: 0 }).get(day)!;
  for (const r of rows) {
    const s = start.get(r.who);
    if (!s || r.day < s) continue;
    const d = get(r.day);
    if (r.active || r.votes || r.posts || r.asks) d.active++;
    if (r.day === s) d.newCreators++;
    d.votes += r.votes;
    d.posts += r.posts;
    d.questions += r.questions;
    d.asks += r.asks;
  }
  return [...out.values()].sort((a, b) => b.day.localeCompare(a.day));
}
