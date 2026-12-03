import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { nyDayOf } from "./brain-top-rules";
import { personDayRows } from "./creators";
import { retentionCohorts, retentionCurve, SEGMENT_ORDER, type CurvePoint, type Segment } from "./retention-rules";

/**
 * Retention curves for the Brain (Shimon, Dec 1 2026): cohorts by first day used; creators vs signed up (Dec 3) vs
 * everyone else. "Signed up" = the Brain's usual sign-up rule (email, finished sign-up, not banned, not an admin;
 * `brainScope().ua` plus onboarded).
 */
export async function retentionStats(view: BrainView, maxN = 14) {
  const [rows, scope] = await Promise.all([personDayRows(view), brainScope(view, 1)]);
  const accounts = await db.execute<{ id: string }>(sql`SELECT u.id FROM "user" u WHERE u.onboarded_at IS NOT NULL AND ${scope.ua}`);
  const signedUp = new Set([...accounts].map((r) => r.id));
  const today = nyDayOf(new Date());
  const cohorts = retentionCohorts(rows, today, maxN, signedUp);
  const curves = Object.fromEntries(SEGMENT_ORDER.map((s) => [s, retentionCurve(cohorts, s, today, maxN)])) as Record<Segment, CurvePoint[]>;
  return { today, maxN, cohorts, curves };
}
export type RetentionStats = Awaited<ReturnType<typeof retentionStats>>;
