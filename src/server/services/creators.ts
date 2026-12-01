import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { brainScope, WHO_E, WHO_V, type BrainView } from "./brain";
import { nyDayOf } from "./brain-top-rules";
import { creatorDays, people, summarize, type DayRow } from "./creators-rules";

const TZ = "America/New_York";
const nyDay = (col: ReturnType<typeof sql>) => sql`to_char((${col} AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD')`;

/**
 * Creators cohort for /admin/brain?tab=creators (Alex, Dec 1 2026): people who posted a real battle or asked Pickbot,
 * from the clean start date on (ignores the page window, so a person's whole history counts). One row per person ×
 * New York day: votes, visited, battles posted, Pickbot questions; the math is in creators-rules.ts.
 * A guest's anonymous post (post-to-keep-voting wall) counts for their browser, or the account it was linked to.
 * Pickbot crowd questions (posted as @askedviapickbot) count once, as the asker's Pickbot question.
 */
/** One row per person × New York day (votes, visited, battles posted, Pickbot questions), Clean/All scope. */
export async function personDayRows(view: BrainView): Promise<DayRow[]> {
  const scope = await brainScope(view, 3650);
  const { since, ev, vt, bt } = scope;
  const rows = await db.execute<{ who: string; day: string; votes: number; active: boolean; posts: number; asks: number; questions: number }>(sql`
    WITH v AS (
      SELECT ${WHO_V} AS who, ${nyDay(sql`v.created_at`)} AS day, count(*)::int AS votes
      FROM vote v LEFT JOIN device dv ON dv.id = v.device_id
      WHERE v.created_at >= ${since} AND NOT v.flagged AND ${vt} GROUP BY 1, 2
    ),
    s AS (
      SELECT DISTINCT ${WHO_E} AS who, ${nyDay(sql`e.created_at`)} AS day
      FROM analytics_event e LEFT JOIN device d ON d.id = e.device_id
      WHERE e.name = 'session_start' AND e.created_at >= ${since} AND ${ev}
    ),
    p AS (
      SELECT CASE WHEN u.guest_device_id IS NOT NULL THEN COALESCE(gd.user_id, u.guest_device_id) ELSE u.id END AS who,
        ${nyDay(sql`b.created_at`)} AS day, count(*)::int AS posts
      FROM battle b JOIN "user" u ON u.id = b.author_id LEFT JOIN device gd ON gd.id = u.guest_device_id
      WHERE b.created_at >= ${since} AND ${bt} AND b.id NOT LIKE 'seed\_%'
        AND COALESCE((b.tags->>'pickbot')::boolean, false) = false
      GROUP BY 1, 2
    ),
    a AS (
      SELECT ${WHO_E} AS who, ${nyDay(sql`e.created_at`)} AS day, count(*)::int AS asks,
        count(*) FILTER (WHERE COALESCE((e.props->>'followUp')::boolean, false) = false)::int AS questions
      FROM analytics_event e LEFT JOIN device d ON d.id = e.device_id
      WHERE e.name = 'pickbot_asked' AND e.created_at >= ${since} AND ${ev}
      GROUP BY 1, 2
    ),
    k AS (SELECT who, day FROM v UNION SELECT who, day FROM s UNION SELECT who, day FROM p UNION SELECT who, day FROM a)
    SELECT k.who, k.day, COALESCE(v.votes, 0) AS votes, (s.who IS NOT NULL) AS active,
      COALESCE(p.posts, 0) AS posts, COALESCE(a.asks, 0) AS asks, COALESCE(a.questions, 0) AS questions
    FROM k
    LEFT JOIN v ON v.who = k.who AND v.day = k.day
    LEFT JOIN s ON s.who = k.who AND s.day = k.day
    LEFT JOIN p ON p.who = k.who AND p.day = k.day
    LEFT JOIN a ON a.who = k.who AND a.day = k.day
    WHERE k.who IS NOT NULL`);
  return [...rows];
}

export async function creatorStats(view: BrainView) {
  const dayRows = await personDayRows(view);
  const today = nyDayOf(new Date());
  const all = people(dayRows, today);
  const creators = all.filter((p) => p.creator);
  const others = all.filter((p) => !p.creator);

  // Handles for the people list (no emails). Guests have no account: shown as "Guest ·abcd".
  const ids = creators.map((c) => c.who);
  const names = ids.length
    ? await db.execute<{ id: string; handle: string | null; guest: boolean; signed_up: boolean }>(sql`
        SELECT u.id, u.handle, (u.guest_device_id IS NOT NULL) AS guest, (u.email IS NOT NULL AND u.onboarded_at IS NOT NULL) AS signed_up
        FROM "user" u WHERE u.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)
    : [];
  const byId = new Map([...names].map((n) => [n.id, n]));

  return {
    today,
    creators: summarize(creators),
    others: summarize(others),
    split: {
      posted: creators.filter((c) => c.how === "posted").length,
      pickbot: creators.filter((c) => c.how === "pickbot").length,
      both: creators.filter((c) => c.how === "both").length,
    },
    posters: creators.filter((c) => c.posts > 0).length,
    postedAgain: creators.filter((c) => c.postDays >= 2).length,
    askedAgain: creators.filter((c) => c.questions >= 2).length,
    askers: creators.filter((c) => c.asks > 0).length,
    days: creatorDays(dayRows, all),
    people: creators
      .map((c) => {
        const n = byId.get(c.who);
        return { ...c, handle: n && !n.guest ? n.handle : null, signedUp: !!n?.signed_up };
      })
      .sort((a, b) => b.lastDay.localeCompare(a.lastDay) || b.votesLast7 - a.votesLast7),
  };
}
export type CreatorStats = Awaited<ReturnType<typeof creatorStats>>;
