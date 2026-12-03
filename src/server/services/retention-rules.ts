/**
 * Retention curves (Shimon, Dec 1 2026): pure math, tested in tests/unit/retention.test.ts.
 * A cohort = everyone whose first day using the product (visited, voted, posted or asked Pickbot) was the same New York
 * day. Day N = N days after that first day; a person counts as retained on day N if they used the product that day.
 * Segments (Shimon, Dec 3 2026: + signed up): creators (ever posted a real battle or asked Pickbot), signed up (made an
 * account: email + finished sign-up), everyone else (neither). Creators and signed up overlap: someone who did both
 * counts in both lines.
 */
import { addDays, daysBetween, type DayRow } from "./creators-rules";

export type Segment = "creators" | "signedUp" | "others";
export const SEGMENT_ORDER: Segment[] = ["creators", "signedUp", "others"];
export type Cohort = {
  day: string;
  segment: Segment;
  size: number;
  /** People active on day N (index N). null = that day hasn't happened yet. */
  active: (number | null)[];
};
export type CurvePoint = { n: number; retained: number; people: number; pct: number | null };

const used = (r: DayRow) => r.active || r.votes > 0 || r.posts > 0 || r.asks > 0;

/** `signedUp` = the people (same ids as `rows[].who`) who made an account. */
export function retentionCohorts(rows: DayRow[], today: string, maxN = 14, signedUp: Set<string> = new Set()): Cohort[] {
  const by = new Map<string, { days: Set<string>; creator: boolean }>();
  for (const r of rows) {
    const p = by.get(r.who) ?? { days: new Set<string>(), creator: false };
    if (used(r)) p.days.add(r.day);
    if (r.posts > 0 || r.asks > 0) p.creator = true;
    by.set(r.who, p);
  }
  const cohorts = new Map<string, Cohort>();
  for (const [who, p] of by) {
    if (!p.days.size) continue;
    const first = [...p.days].sort()[0];
    if (first > today) continue;
    const segs: Segment[] = [];
    if (p.creator) segs.push("creators");
    if (signedUp.has(who)) segs.push("signedUp");
    if (!segs.length) segs.push("others");
    for (const segment of segs) {
      const key = `${first}|${segment}`;
      let c = cohorts.get(key);
      if (!c) {
        const reach = Math.min(maxN, daysBetween(first, today));
        c = { day: first, segment, size: 0, active: Array.from({ length: maxN + 1 }, (_, n) => (n <= reach ? 0 : null)) };
        cohorts.set(key, c);
      }
      c.size++;
      c.active.forEach((v, n) => {
        if (v !== null && p.days.has(addDays(first, n))) c.active[n] = v + 1;
      });
    }
  }
  return [...cohorts.values()].sort((a, b) => b.day.localeCompare(a.day) || SEGMENT_ORDER.indexOf(a.segment) - SEGMENT_ORDER.indexOf(b.segment));
}

/**
 * Average curve for a segment: for each day N, people retained ÷ people whose day N is complete (before today; day 0
 * always counts). Weighted by cohort size, so big days count more.
 */
export function retentionCurve(cohorts: Cohort[], segment: Segment, today: string, maxN = 14): CurvePoint[] {
  return Array.from({ length: maxN + 1 }, (_, n) => {
    let retained = 0;
    let people = 0;
    for (const c of cohorts) {
      if (c.segment !== segment) continue;
      const v = c.active[n];
      if (v == null) continue;
      if (n > 0 && addDays(c.day, n) >= today) continue; // today isn't over yet
      retained += v;
      people += c.size;
    }
    return { n, retained, people, pct: people ? retained / people : null };
  });
}
