/**
 * Votes per sign-up per day, cohorted by sign-up day (Shimon, Dec 3 2026). Sign-ups = the Brain's sign-up rule
 * (`brainScope().us`); votes = the account's own votes plus its linked browsers' (device.user_id), never flagged, and
 * the Clean view's usual vote rules (no seed votes, admins, from the clean start). Math in signup-votes-rules.ts.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { nyDayOf } from "./brain-top-rules";
import { signupVoteCohorts, signupVoteCurve, type SignupVoteRow } from "./signup-votes-rules";

const TZ = "America/New_York";
export const SV_DAYS = 28;

export async function signupVoteStats(view: BrainView, maxN = 14) {
  const { since, us, vt } = await brainScope(view, SV_DAYS);
  const rows = await db.execute<{ who: string; day: string; n: number | null; votes: number }>(sql`
    WITH s AS (
      SELECT u.id, u.onboarded_at, (u.onboarded_at AT TIME ZONE ${TZ})::date AS d
      FROM "user" u WHERE u.onboarded_at > ${since} AND ${us}
    )
    SELECT s.id AS who, to_char(s.d, 'YYYY-MM-DD') AS day, NULL::int AS n, 0 AS votes FROM s
    UNION ALL
    SELECT s.id, to_char(s.d, 'YYYY-MM-DD'),
      CASE WHEN v.created_at < s.onboarded_at THEN -1 ELSE ((v.created_at AT TIME ZONE ${TZ})::date - s.d) END,
      count(*)::int
    FROM vote v LEFT JOIN device dv ON dv.id = v.device_id
      JOIN s ON s.id = COALESCE(v.user_id, dv.user_id)
    WHERE NOT v.flagged AND ${vt} AND v.created_at < s.onboarded_at + make_interval(days => ${maxN + 2})
    GROUP BY 1, 2, 3`);
  const data: SignupVoteRow[] = [...rows].map((r) => ({ who: r.who, day: r.day, n: r.n == null ? null : Number(r.n), votes: Number(r.votes) }));
  const today = nyDayOf(new Date());
  const cohorts = signupVoteCohorts(data, today, maxN);
  return { today, maxN, cohorts, curve: signupVoteCurve(cohorts, today, maxN) };
}
export type SignupVoteStats = Awaited<ReturnType<typeof signupVoteStats>>;
