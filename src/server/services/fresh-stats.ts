/**
 * Fresh battles test results for Brain → Experiments (Shimon, Dec 3 2026). Battles: real people's (stamped with a
 * group at posting, so only those), not deleted/hidden, not asking presets, plus the Clean view's battle rules. Votes:
 * not flagged, not seed, plus the Clean view's vote rules. Poster = the person who posted (the asker for a Pickbot crowd
 * question, the browser for a guest's wall post). Math in fresh-stats-rules.ts.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { getEconomy } from "./config";
import { nyDayOf } from "./brain-top-rules";
import { freshResults, type FreshBattleRow } from "./fresh-stats-rules";

const TZ = "America/New_York";

export async function freshStats(view: BrainView) {
  const [scope, e] = await Promise.all([brainScope(view, 60), getEconomy()]);
  const { since, bt, vt } = scope;
  const today = nyDayOf(new Date());
  const rows = await db.execute<{
    id: string;
    arm: string;
    day: string;
    age_min: number;
    v10: number;
    v60: number;
    v24: number;
    first_min: number | null;
    back: boolean;
    pred: number | null;
    votes_a: number;
    votes_b: number;
  }>(sql`
    WITH b AS (
      SELECT b.id, b.tags->'fresh'->>'arm' AS arm, b.created_at, b.votes_a, b.votes_b,
        (b.tags->'prediction'->>'a')::float AS pred,
        (b.created_at AT TIME ZONE ${TZ})::date AS d,
        COALESCE((SELECT pt.user_id FROM pickbot_thread pt WHERE pt.battle_id = b.id LIMIT 1), b.author_id) AS poster,
        u.guest_device_id AS gdev
      FROM battle b JOIN "user" u ON u.id = b.author_id
      WHERE b.tags ? 'fresh' AND b.created_at > ${since} AND b.status NOT IN ('DELETED', 'HIDDEN')
        AND (b.tags->>'askingPreset') IS NULL AND ${bt}
    )
    SELECT b.id, b.arm, to_char(b.d, 'YYYY-MM-DD') AS day, extract(epoch FROM now() - b.created_at) / 60 AS age_min,
      b.pred, b.votes_a, b.votes_b, vv.v10, vv.v60, vv.v24, vv.first_min,
      EXISTS (
        SELECT 1 FROM analytics_event e LEFT JOIN device d ON d.id = e.device_id
        WHERE e.name = 'session_start' AND e.created_at > b.created_at AND e.created_at < b.created_at + interval '50 hours'
          AND (e.created_at AT TIME ZONE ${TZ})::date = b.d + 1
          AND (e.user_id = b.poster OR d.user_id = b.poster OR (b.gdev IS NOT NULL AND e.device_id = b.gdev))
      ) AS back
    FROM b
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE v.created_at < b.created_at + interval '10 minutes')::int AS v10,
        count(*) FILTER (WHERE v.created_at < b.created_at + interval '1 hour')::int AS v60,
        count(*) FILTER (WHERE v.created_at < b.created_at + interval '24 hours')::int AS v24,
        extract(epoch FROM min(v.created_at) - b.created_at) / 60 AS first_min
      FROM vote v
      WHERE v.battle_id = b.id AND v.created_at >= b.created_at AND NOT v.flagged AND COALESCE(v.source, '') <> 'seed' AND ${vt}
    ) vv ON true`);
  const data: FreshBattleRow[] = [...rows]
    .filter((r) => r.arm === "on" || r.arm === "holdout")
    .map((r) => ({
      id: r.id,
      arm: r.arm as FreshBattleRow["arm"],
      day: r.day,
      ageMin: Number(r.age_min),
      v10: Number(r.v10 ?? 0),
      v60: Number(r.v60 ?? 0),
      v24h: Number(r.v24 ?? 0),
      firstMin: r.first_min == null ? null : Math.max(0, Number(r.first_min)),
      // The next day has to be over before "came back next day" is known.
      posterBack: addDay(r.day) < today ? !!r.back : null,
      pred: r.pred == null ? null : Number(r.pred),
      votesA: Number(r.votes_a),
      votesB: Number(r.votes_b),
    }));
  return { on: e.freshOn > 0, holdoutPct: e.freshHoldoutPct, boost: { hours: e.freshBoostHours, votes: e.freshBoostVotes, slots: e.freshBoostSlots }, target: e.freshTarget, ...freshResults(data) };
}
export type FreshStats = Awaited<ReturnType<typeof freshStats>>;

function addDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
