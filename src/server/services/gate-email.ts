/**
 * "Ask gate timing × email lock" test (Alex + Shimon, Dec 1 2026; pure rules + why in gate-email-rules.ts).
 * Six groups: the "post a question" wall after 2 / 3 / 4 votes × the email box after a guest posts optional /
 * required, plus (Dec 5) "No question required" (no wall) for `gateEmailNoGatePct` of new people. Starts by itself at economy `gateEmailTestFrom` (New York time; 0 = off), and only people first seen
 * from then on join, so the day before is a clean baseline. Groups are saved in `experiment_assignment`
 * (`gate_email_v1`) per account, else browser; a guest keeps their group when they sign up.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { devices, experimentAssignments, type User } from "../db/schema";
import { AppError } from "../errors";
import { isAdmin } from "../viewer";
import { getEconomy } from "./config";
import { adminIds } from "./brain";
import { meansP, twoProportionP } from "./gate-test-rules";
import {
  GATE_EMAIL_ARMS,
  GATE_EMAIL_CONTROL,
  GATE_EMAIL_EXPERIMENT,
  canJoin,
  daysNeeded,
  e2eArm,
  isGateEmailArm,
  nyStart,
  peopleForMean,
  peopleForRate,
  assignGateEmailArm,
  splitWays,
  summarizeGateEmail,
  tradeoff,
  type GateEmailArm,
  type GateEmailPerson,
} from "./gate-email-rules";

type Viewer = { user: User | null; deviceId: string | null };

async function saved(units: string[]): Promise<{ unit: string; arm: GateEmailArm } | null> {
  if (!units.length) return null;
  const rows = await db
    .select({
      unit: experimentAssignments.unitId,
      arm: experimentAssignments.arm,
    })
    .from(experimentAssignments)
    .where(and(eq(experimentAssignments.experiment, GATE_EMAIL_EXPERIMENT), inArray(experimentAssignments.unitId, units)));
  // The first unit given wins (the account over its browsers).
  for (const u of units) {
    const r = rows.find((x) => x.unit === u);
    if (r && isGateEmailArm(r.arm)) return { unit: u, arm: r.arm };
  }
  return null;
}

/**
 * This person's group, or null = not in the test (before the start, seen before it, admins, test off). Saved on first
 * sight after the start.
 */
export async function gateEmailArm(v: Viewer, now = new Date()): Promise<GateEmailArm | null> {
  const unit = v.user?.id ?? v.deviceId;
  if (!unit || (v.user && isAdmin(v.user))) return null;
  const { gateEmailTestFrom, gateEmailRequiredOnly, gateEmailNoGatePct } = await getEconomy();
  const start = nyStart(gateEmailTestFrom);
  const e2e = process.env.E2E_RELAX_RATE_LIMITS === "true";
  // End-to-end runs can test a marked browser before the start (the start time itself is unit-tested).
  const e2ePinned = e2e && !!(e2eArm(unit) || (v.deviceId && e2eArm(v.deviceId)));
  if (!start || (now < start && !e2ePinned)) return null;

  // Already in? (the account, else any browser it was used on / this browser)
  const devs = v.user ? await db.select({ id: devices.id, at: devices.createdAt }).from(devices).where(eq(devices.userId, v.user.id)) : [];
  const devIds = devs.map((d) => d.id);
  const units = [unit, ...devIds.filter((d) => d !== unit), ...(v.user && v.deviceId && !devIds.includes(v.deviceId) ? [v.deviceId] : [])];
  const have = await saved(units);
  if (have) {
    // A guest who just signed up: save the browser's group on the account too, so it sticks on other devices.
    if (have.unit !== unit) await db.insert(experimentAssignments).values({ experiment: GATE_EMAIL_EXPERIMENT, unitId: unit, arm: have.arm }).onConflictDoNothing();
    return have.arm;
  }

  // Under end-to-end tests only browsers marked "gate6_<group>" join, so the rest of the suite is untouched.
  if (e2e) {
    const pinned = units.map(e2eArm).find(Boolean) ?? null;
    if (!pinned) return null;
    await db.insert(experimentAssignments).values({ experiment: GATE_EMAIL_EXPERIMENT, unitId: unit, arm: pinned }).onConflictDoNothing();
    return pinned;
  }

  // Only people first seen from the start on.
  let firstSeen: Date | null = null;
  if (v.user) {
    // An account counts from its own creation or its earliest browser, whichever came first.
    firstSeen = [v.user.createdAt, ...devs.map((d) => d.at)].reduce<Date | null>((m, d) => (d && (!m || d < m) ? d : m), null);
  } else if (v.deviceId) {
    const [d] = await db.select({ at: devices.createdAt }).from(devices).where(eq(devices.id, v.deviceId));
    firstSeen = d?.at ?? null;
  }
  if (!canJoin({ firstSeen, start, now })) return null;

  const arm = assignGateEmailArm(unit, { requiredOnly: gateEmailRequiredOnly === 1, noGatePct: gateEmailNoGatePct });
  await db.insert(experimentAssignments).values({ experiment: GATE_EMAIL_EXPERIMENT, unitId: unit, arm }).onConflictDoNothing();
  return (await saved([unit]))?.arm ?? arm;
}

/**
 * A signed-out browser's group, read only (never joins): for pages like the homepage, where being seen must not put
 * someone in the test (it counts people who reached voting).
 */
export async function gateEmailArmSaved(deviceId: string): Promise<GateEmailArm | null> {
  return (await saved([deviceId]))?.arm ?? null;
}

/** The arm, never throwing (the test must never break voting or pages). */
export async function gateEmailArmSafe(v: Viewer): Promise<GateEmailArm | null> {
  try {
    return await gateEmailArm(v);
  } catch (err) {
    console.error("[gate email]", err);
    return null;
  }
}

export function emailRequiredError() {
  return new AppError("EMAIL_REQUIRED", "Enter your email to keep voting");
}

/** Results for /admin/brain: one row per person in the test, plus the baseline (people first seen the day before). */
export async function gateEmailResults() {
  const e = await getEconomy();
  const start = nyStart(e.gateEmailTestFrom);
  const { ids } = await adminIds();
  const notAdmin = (col: ReturnType<typeof sql.raw>) =>
    ids.length
      ? sql`${col} NOT IN (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`
      : sql`true`;
  const startIso = (start ?? new Date()).toISOString();
  const baseFromIso = new Date((start ?? new Date()).getTime() - 24 * 3600_000).toISOString();
  const rows = await db.execute<{
    arm: string;
    votes: number;
    visits: number;
    saw_wall: boolean;
    posted: boolean;
    battles: number;
    signed_up: boolean;
    saw_email: boolean;
    gave_email: boolean;
    returned: boolean;
  }>(sql`
    WITH units AS (
      SELECT a.unit_id, a.arm, a.created_at FROM experiment_assignment a
      WHERE a.experiment = ${GATE_EMAIL_EXPERIMENT} AND ${notAdmin(sql.raw("a.unit_id"))}
      UNION ALL
      -- Baseline: browsers first seen in the 24 hours before the start (the clean day), counted the same way. The test
      -- only puts people in when they reach voting (a vote, the Vote page or the quick post form; postGateCheck,
      -- mustPost), so the baseline needs the same: a browser that only saw the homepage (or a crawler) is left out.
      SELECT d.id, 'baseline', d.created_at FROM device d
      WHERE ${start ? sql`true` : sql`false`} AND d.created_at >= ${baseFromIso} AND d.created_at < ${startIso}
        AND d.id NOT LIKE 'seedvote_%' AND (d.user_id IS NULL OR ${notAdmin(sql.raw("d.user_id"))})
        AND (EXISTS (SELECT 1 FROM vote v WHERE v.device_id = d.id AND COALESCE(v.source, '') <> 'seed')
          OR EXISTS (SELECT 1 FROM analytics_event g WHERE g.device_id = d.id AND g.name = 'page_view'
            AND (g.props->>'path' = '/vote' OR g.props->>'path' LIKE '/post/quick%')))
    ),
    p AS (
      SELECT x.unit_id, x.arm, x.created_at,
        CASE WHEN u.id IS NULL THEN x.unit_id END AS did, COALESCE(u.id, d.user_id) AS acct
      FROM units x
      LEFT JOIN "user" u ON u.id = x.unit_id
      LEFT JOIN device d ON d.id = x.unit_id
    )
    SELECT p.arm,
      (SELECT count(*)::int FROM vote v WHERE NOT v.flagged AND COALESCE(v.source, '') <> 'seed'
        AND (v.user_id = p.acct OR (p.did IS NOT NULL AND v.device_id = p.did))) AS votes,
      -- Every visit, like votes (the group is saved mid-visit, so counting from then would miss the first one).
      (SELECT count(*)::int FROM analytics_event r WHERE r.name = 'session_start'
        AND (r.user_id = p.acct OR r.device_id = p.did)) AS visits,
      EXISTS (SELECT 1 FROM analytics_event g WHERE g.name = 'post_gate_shown' AND (g.user_id = p.acct OR g.device_id = p.did)) AS saw_wall,
      (EXISTS (SELECT 1 FROM battle b WHERE b.author_id = p.acct AND b.created_at >= p.created_at)
        OR EXISTS (SELECT 1 FROM battle b JOIN "user" gu ON gu.id = b.author_id WHERE gu.guest_device_id = p.did)) AS posted,
      ((SELECT count(*)::int FROM battle b WHERE b.author_id = p.acct AND b.created_at >= p.created_at)
        + (SELECT count(*)::int FROM battle b JOIN "user" gu ON gu.id = b.author_id WHERE gu.guest_device_id = p.did
            AND (p.acct IS NULL OR b.author_id <> p.acct))) AS battles,
      EXISTS (SELECT 1 FROM "user" su WHERE su.id = p.acct AND su.email IS NOT NULL AND su.onboarded_at IS NOT NULL AND su.banned_at IS NULL) AS signed_up,
      EXISTS (SELECT 1 FROM analytics_event g WHERE g.name IN ('post_notify_shown', 'email_gate_shown') AND (g.user_id = p.acct OR g.device_id = p.did)) AS saw_email,
      EXISTS (SELECT 1 FROM "user" su WHERE su.id = p.acct AND su.email IS NOT NULL AND su.banned_at IS NULL) AS gave_email,
      EXISTS (SELECT 1 FROM analytics_event r WHERE r.name = 'session_start' AND (r.user_id = p.acct OR r.device_id = p.did)
        AND (r.created_at AT TIME ZONE 'America/New_York')::date > (p.created_at AT TIME ZONE 'America/New_York')::date) AS returned
    FROM p`);
  const people: GateEmailPerson[] = [...rows]
    .filter((r) => r.arm === "baseline" || isGateEmailArm(r.arm))
    .map((r) => ({
      arm: r.arm as GateEmailPerson["arm"],
      votes: Number(r.votes),
      visits: Number(r.visits),
      sawWall: r.saw_wall,
      posted: r.posted,
      battles: Number(r.battles),
      signedUp: r.signed_up,
      sawEmail: r.saw_email,
      gaveEmail: r.gave_email,
      returned: r.returned,
    }));
  const s = summarizeGateEmail(people);
  const c = s.arms[GATE_EMAIL_CONTROL];
  const vs = Object.fromEntries(
    GATE_EMAIL_ARMS.map((a) => {
      const t = s.arms[a];
      return [
        a,
        {
          pVotes: a === GATE_EMAIL_CONTROL ? null : meansP(c.voteList, t.voteList),
          pPosted: a === GATE_EMAIL_CONTROL ? null : twoProportionP(c.posted, c.people, t.posted, t.people),
          pEmail: a === GATE_EMAIL_CONTROL ? null : twoProportionP(c.gaveEmail, c.people, t.gaveEmail, t.people),
          pSignup: a === GATE_EMAIL_CONTROL ? null : twoProportionP(c.signedUp, c.people, t.signedUp, t.people),
        },
      ];
    }),
  ) as Record<GateEmailArm, { pVotes: number | null; pPosted: number | null; pEmail: number | null; pSignup: number | null }>;

  // How long until it can tell? New people per day: the test's own pace once running, else the baseline day.
  const inTest = GATE_EMAIL_ARMS.reduce((t, a) => t + s.arms[a].people, 0);
  const runDays = start ? Math.max(0, (Date.now() - start.getTime()) / 86400_000) : 0;
  const perDay = runDays >= 0.5 ? inTest / runDays : s.baseline.people;
  const all = [...s.baseline.voteList, ...GATE_EMAIL_ARMS.flatMap((a) => s.arms[a].voteList)];
  const pool = (k: "posted" | "gaveEmail") => {
    const n = s.baseline.people + inTest;
    const x = s.baseline[k] + GATE_EMAIL_ARMS.reduce((t, a) => t + s.arms[a][k], 0);
    return n ? x / n : 0;
  };
  const needVotes = peopleForMean(all, 0.25);
  const needPosted = peopleForRate(pool("posted"), 0.5);
  const needEmail = peopleForRate(pool("gaveEmail"), 0.5);
  const ways = splitWays({ requiredOnly: e.gateEmailRequiredOnly === 1, noGatePct: e.gateEmailNoGatePct });
  return {
    ...s,
    vs,
    tradeoff: tradeoff(s.arms, s.baseline),
    from: e.gateEmailTestFrom,
    requiredOnly: e.gateEmailRequiredOnly === 1,
    noGatePct: e.gateEmailNoGatePct,
    startedAt: start && Date.now() >= start.getTime() ? start.toISOString() : null,
    startsAt: start?.toISOString() ?? null,
    perDay,
    power: {
      votes: { need: needVotes, days: daysNeeded(needVotes, perDay, ways) },
      posted: {
        need: needPosted,
        days: daysNeeded(needPosted, perDay, ways),
        rate: pool("posted"),
      },
      email: {
        need: needEmail,
        days: daysNeeded(needEmail, perDay, ways),
        rate: pool("gaveEmail"),
      },
    },
  };
}
