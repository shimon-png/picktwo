/**
 * Team inbox notices (Shimon, Dec 1 2026): every new sign-up and every new battle emails info@crowdpick.ai
 * (TEAM_NOTIFY_EMAIL overrides; "" = off). Sent after the response (`after()`), never blocks or fails a request.
 * Needs Resend (AUTH_RESEND_KEY); without it the email is only printed in the server log.
 * Auto-seeded battles never come through here (they don't use createBattle). Logged as `team_notify`.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { sendEmail } from "../email";
import { track } from "../analytics";
import { appUrl } from "@/lib/utils";
import { AGE_RANGES } from "@/lib/constants";
import { battleEmail, signupEmail, teamEmail, type BattleFacts } from "@/lib/team-notify";
import { classifySource, SOURCE_LABELS } from "./acquisition-rules";

const nyTime = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " New York time";

async function send(kind: "signup" | "battle", mail: { subject: string; text: string; html: string }) {
  const to = teamEmail(process.env.TEAM_NOTIFY_EMAIL);
  if (!to) return;
  const r = await sendEmail({ to, ...mail }).catch(() => ({ ok: false }));
  track("team_notify", { kind, sent: r.ok }, {});
}

/** `deviceId` = the browser they signed up on: its guest votes only move to the account on the next page load. */
export async function notifyTeamSignup(userId: string, deviceId: string | null = null) {
  try {
    const [u] = await db.execute<{ handle: string | null; sex: string | null; age_range: string | null; onboarded_at: string | null; touch: Record<string, unknown> | null; votes: number }>(sql`
      SELECT u.handle, u.sex, u.age_range, u.onboarded_at::text AS onboarded_at,
        (SELECT x.props FROM (
          (SELECT e.props, e.created_at FROM analytics_event e WHERE e.user_id = u.id AND e.name = 'session_start' ORDER BY e.created_at LIMIT 1)
          UNION ALL
          (SELECT e.props, e.created_at FROM device d JOIN analytics_event e ON e.device_id = d.id
            WHERE d.user_id = u.id AND e.name = 'session_start' ORDER BY e.created_at LIMIT 1)
          UNION ALL
          (SELECT e.props, e.created_at FROM analytics_event e
            WHERE ${deviceId}::text IS NOT NULL AND e.device_id = ${deviceId} AND e.name = 'session_start' ORDER BY e.created_at LIMIT 1)
        ) x ORDER BY x.created_at LIMIT 1) AS touch,
        (SELECT count(*)::int FROM vote v WHERE (v.user_id = u.id OR (${deviceId}::text IS NOT NULL AND v.device_id = ${deviceId} AND v.user_id IS NULL))
          AND NOT v.flagged AND COALESCE(v.source, '') <> 'seed' AND v.created_at <= COALESCE(u.onboarded_at, now())) AS votes
      FROM "user" u WHERE u.id = ${userId}`);
    if (!u) return;
    await send(
      "signup",
      signupEmail({
        handle: u.handle,
        at: nyTime(u.onboarded_at ? new Date(u.onboarded_at) : new Date()),
        source: SOURCE_LABELS[classifySource(u.touch)],
        votesBefore: Number(u.votes),
        sex: u.sex === "FEMALE" ? "Woman" : u.sex === "MALE" ? "Man" : null,
        ageRange: AGE_RANGES.find((a) => a.id === u.age_range)?.label ?? null,
        journeyUrl: appUrl(`/admin/journey/person/${encodeURIComponent(userId)}`),
      }),
    );
  } catch (e) {
    console.error("[team-notify] signup", e);
  }
}

export async function notifyTeamBattle(battleId: string, how: BattleFacts["how"]) {
  try {
    const [b] = await db.execute<{
      slug: string; title: string; context: string | null; status: string; created_at: string; anon: boolean;
      handle: string | null; guest: boolean; a: string; b: string; photos: number;
    }>(sql`
      SELECT b.slug, b.title, b.context, b.status, b.created_at::text AS created_at,
        COALESCE((b.tags->>'anon')::boolean, false) AS anon, u.handle, (u.guest_device_id IS NOT NULL) AS guest,
        oa.label AS a, ob.label AS b, ((oa.image_url IS NOT NULL)::int + (ob.image_url IS NOT NULL)::int) AS photos
      FROM battle b JOIN "user" u ON u.id = b.author_id
      JOIN "option" oa ON oa.battle_id = b.id AND oa.side = 'A'
      JOIN "option" ob ON ob.battle_id = b.id AND ob.side = 'B'
      WHERE b.id = ${battleId}`);
    if (!b) return;
    // Anonymous battles stay anonymous here too (same as the admin pages); guests have no real username.
    const poster = b.guest ? "A guest (no account)" : b.anon ? "Anonymous" : b.handle ? `@${b.handle}` : "someone";
    await send(
      "battle",
      battleEmail({
        title: b.title,
        context: b.context,
        a: b.a,
        b: b.b,
        photos: Number(b.photos),
        poster,
        anon: b.anon && !b.guest,
        how,
        inReview: b.status === "HIDDEN",
        at: nyTime(new Date(b.created_at)),
        battleUrl: appUrl(`/b/${b.slug}`),
        moderateUrl: appUrl("/admin/low-content"),
      }),
    );
  } catch (e) {
    console.error("[team-notify] battle", e);
  }
}
