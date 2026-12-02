/**
 * Votes per hour since posting, one line per posting day (Shimon, Dec 2 2026). Real people's battles only: not seed
 * content, posted by someone with an email, a guest's anonymous wall post, or a Pickbot crowd question; never deleted
 * or hidden ones. Votes: never flagged or seed votes. The Clean view also applies the Brain's usual rules (no admins,
 * from the clean start date). Math in votes-per-hour-rules.ts.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { votesPerHour, type BattleHourRow } from "./votes-per-hour-rules";

const TZ = "America/New_York";
export const VPH_DAYS = 14;
export const VPH_MAX_HOURS = 72;

export async function votesPerHourStats(view: BrainView) {
  const scope = await brainScope(view, VPH_DAYS);
  const { since, bt, vt } = scope;
  const rows = await db.execute<{ battle: string; day: string; age_hours: number; hour: number; votes: number }>(sql`
    WITH b AS (
      SELECT b.id, b.created_at, to_char((b.created_at AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS day,
        extract(epoch FROM now() - b.created_at) / 3600.0 AS age_hours
      FROM battle b JOIN "user" u ON u.id = b.author_id
      WHERE b.created_at > ${since} AND b.status NOT IN ('DELETED', 'HIDDEN') AND b.id NOT LIKE 'seed\\_%'
        AND (b.tags->>'askingPreset') IS NULL
        AND (u.email IS NOT NULL OR u.guest_device_id IS NOT NULL OR COALESCE((b.tags->>'pickbot')::boolean, false))
        AND ${bt}
    )
    SELECT b.id AS battle, b.day, b.age_hours, -1 AS hour, 0 AS votes FROM b
    UNION ALL
    SELECT b.id, b.day, b.age_hours, floor(extract(epoch FROM v.created_at - b.created_at) / 3600)::int AS hour, count(*)::int AS votes
    FROM b JOIN vote v ON v.battle_id = b.id
    WHERE NOT v.flagged AND COALESCE(v.source, '') <> 'seed' AND ${vt}
      AND v.created_at >= b.created_at AND v.created_at < b.created_at + make_interval(hours => ${VPH_MAX_HOURS})
    GROUP BY 1, 2, 3, 4`);
  const data: BattleHourRow[] = [...rows].map((r) => ({ battle: r.battle, day: r.day, ageHours: Number(r.age_hours), hour: Number(r.hour), votes: Number(r.votes) }));
  return { lines: votesPerHour(data, VPH_MAX_HOURS), maxHours: VPH_MAX_HOURS };
}
export type VotesPerHourStats = Awaited<ReturnType<typeof votesPerHourStats>>;
