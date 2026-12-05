/**
 * "Post a question to keep voting" A/B test (Shimon, Nov 30 2026). Half the people (economy `postGateTestPct`) must
 * post a question after `postGateAfter` votes: a pop-up they can't close sends them to a simple form (`/post/quick`)
 * and every further vote is refused (POST_REQUIRED) until they post. The other half see nothing new. Anyone who has
 * ever posted (a battle, or a Pickbot crowd question) is exempt.
 *
 * The group is saved per person in `experiment_assignment`: the account, else the guest's browser. A guest's group
 * follows them when they sign up. Guests post anonymously through a hidden account tied to their browser
 * (`user.guest_device_id`); linkDevice() moves those battles to the real account on sign-up.
 * Pure rules + stats in post-gate-rules.ts (tested); results on /admin/brain.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { devices, experimentAssignments, users, type User } from "../db/schema";
import { AppError } from "../errors";
import { track } from "../analytics";
import { isAdmin } from "../viewer";
import { getEconomy } from "./config";
import { adminIds } from "./brain";
import { guestVotesUsed } from "./votes";
import { createBattle } from "./battles";
import { gateEmailArmSafe } from "./gate-email";
import { armAfter, emailLockDecision } from "./gate-email-rules";
import { meansP, twoProportionP } from "./gate-test-rules";
import { POST_GATE_EXPERIMENT, pickPostArm, postGateDecision, summarizePostGate, type PostGateArm, type PostGatePerson } from "./post-gate-rules";
import { generateHandle } from "@/lib/handles";
import type { CreateBattleInput } from "@/lib/validators";

type Viewer = { user: User | null; deviceId: string | null };

async function saved(unit: string): Promise<PostGateArm | null> {
  const [r] = await db
    .select({ arm: experimentAssignments.arm })
    .from(experimentAssignments)
    .where(and(eq(experimentAssignments.experiment, POST_GATE_EXPERIMENT), eq(experimentAssignments.unitId, unit)));
  return (r?.arm as PostGateArm) ?? null;
}

/** This person's group (saved on first sight). Admins, unknown visitors and the test being off → control. */
export async function postGateArm(v: Viewer): Promise<PostGateArm> {
  const unit = v.user?.id ?? v.deviceId;
  if (!unit || (v.user && isAdmin(v.user))) return "control";
  const { postGateTestPct } = await getEconomy();
  // Rolled out (Shimon, Nov 30: the wall won on posts, 17% vs 0%, p = 0.036): at 100% everyone gets it, saved
  // "as is" groups included. 0 turns it off for everyone. Under e2e the "postgate" marker below still decides.
  if (postGateTestPct >= 100 && process.env.E2E_RELAX_RATE_LIMITS !== "true") return "post";
  if (postGateTestPct <= 0) return "control";
  const have = await saved(unit);
  if (have) return have;
  // A guest who signs up keeps the group their browser had.
  let arm: PostGateArm | null = null;
  if (v.user) {
    const devs = await db.select({ id: devices.id }).from(devices).where(eq(devices.userId, v.user.id));
    if (devs.length) {
      const [r] = await db
        .select({ arm: experimentAssignments.arm })
        .from(experimentAssignments)
        .where(and(eq(experimentAssignments.experiment, POST_GATE_EXPERIMENT), inArray(experimentAssignments.unitId, devs.map((d) => d.id))))
        .limit(1);
      arm = (r?.arm as PostGateArm) ?? null;
    }
  }
  // End-to-end test runs (never production): only browsers the test marks "postgate" get the wall, so the rest of
  // the suite's voting isn't stopped at random.
  if (process.env.E2E_RELAX_RATE_LIMITS === "true") arm = unit.includes("postgate") ? "post" : "control";
  arm ??= pickPostArm(unit, postGateTestPct);
  await db.insert(experimentAssignments).values({ experiment: POST_GATE_EXPERIMENT, unitId: unit, arm }).onConflictDoNothing();
  return (await saved(unit)) ?? arm;
}

/** Has this person ever posted? Their battles, their Pickbot crowd questions, or (guest) battles from this browser. */
export async function hasPosted(v: Viewer): Promise<boolean> {
  if (v.user) {
    const [r] = await db.execute<{ yes: boolean }>(sql`
      SELECT EXISTS (SELECT 1 FROM battle WHERE author_id = ${v.user.id})
        OR EXISTS (SELECT 1 FROM pickbot_thread WHERE user_id = ${v.user.id} AND battle_id IS NOT NULL) AS yes`);
    return !!r?.yes;
  }
  if (!v.deviceId) return false;
  const [r] = await db.execute<{ yes: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM battle b JOIN "user" u ON u.id = b.author_id WHERE u.guest_device_id = ${v.deviceId}) AS yes`);
  return !!r?.yes;
}

async function votesUsed(v: Viewer): Promise<number> {
  if (v.user) {
    const [r] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM vote WHERE user_id = ${v.user.id}`);
    return Number(r?.n ?? 0);
  }
  return v.deviceId ? guestVotesUsed(v.deviceId) : 0;
}

/**
 * Before a new vote. `allow` false = refuse it (POST_REQUIRED); `prompt` = show the pop-up after this vote. Pickbot's
 * quick battles are exempt (they're part of a question already being asked).
 */
export type PostGateCheck = { allow: boolean; prompt: boolean; emailAllow: boolean };

export async function postGateCheck(v: Viewer, source: string | undefined): Promise<PostGateCheck> {
  try {
    const [arm, test] = await Promise.all([postGateArm(v), gateEmailArmSafe(v)]);
    const exempt = source === "pickbot";
    // Gate timing × email lock test (gate-email-rules.ts): a guest in an "email required" group who has posted gives
    // an email before voting on. Checked on its own so it holds even if the post wall is turned off.
    const needPosted = arm === "post" || !!test;
    if (!needPosted) return { allow: true, prompt: false, emailAllow: true };
    const e = await getEconomy();
    const [posted, used] = await Promise.all([hasPosted(v), arm === "post" ? votesUsed(v) : Promise.resolve(0)]);
    const { allow: emailAllow } = emailLockDecision({ arm: test, signedIn: !!v.user, posted, exempt });
    if (arm !== "post") return { allow: true, prompt: false, emailAllow };
    // The test's group sets when the wall shows (2, 3 or 4 votes; "No question required" = 0 = never); everyone
    // else keeps postGateAfter.
    const after = test ? armAfter(test) : e.postGateAfter;
    return { ...postGateDecision({ arm, used, after, posted, exempt }), emailAllow };
  } catch (err) {
    // The test must never break voting.
    console.error("[post gate]", err);
    return { allow: true, prompt: false, emailAllow: true };
  }
}

export function postRequiredError() {
  return new AppError("POST_REQUIRED", "Post a question to continue voting");
}

/**
 * For pages: does this viewer have to post (or, having posted, give an email) before voting? Shows that wall on load
 * instead of on the next tap.
 */
export async function mustPost(v: Viewer): Promise<"post" | "email" | null> {
  const r = await postGateCheck(v, "feed");
  return !r.emailAllow ? "email" : !r.allow ? "post" : null;
}

/**
 * A signed-out visitor posts from the quick form: the battle goes up anonymously under a hidden account tied to
 * their browser (created once). Screened like any post. Returns the battle's slug.
 */
export async function guestPost(deviceId: string, input: CreateBattleInput) {
  let [u] = await db.select().from(users).where(eq(users.guestDeviceId, deviceId));
  if (!u) {
    for (let i = 0; i < 5 && !u; i++) {
      const [created] = await db
        .insert(users)
        .values({ handle: generateHandle(), name: "Anonymous", isAdultConfirmed: true, onboardedAt: new Date(), guestDeviceId: deviceId })
        .onConflictDoNothing()
        .returning();
      u = created;
    }
    if (!u) [u] = await db.select().from(users).where(eq(users.guestDeviceId, deviceId));
    if (!u) throw new AppError("CONFLICT", "Couldn't post just now. Please try again.");
  }
  if (u.bannedAt) throw new AppError("FORBIDDEN", "You can't post right now.");
  const res = await createBattle(u, { ...input, anonymous: true, visibility: "PUBLIC" }, { quick: true });
  track("post_gate_posted", { guest: true, slug: res.slug }, { deviceId });
  return res;
}

/** Results for /admin/brain: one row per person in the test (admins left out). */
export async function postGateResults() {
  const e = await getEconomy();
  const { ids } = await adminIds();
  const notAdmin = ids.length ? sql`a.unit_id NOT IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql`true`;
  const rows = await db.execute<{
    arm: PostGateArm;
    votes: number;
    reached: boolean;
    posted_after: boolean;
    posted_ever: boolean;
    signed_up: boolean;
    returned: boolean;
  }>(sql`
    WITH p AS (
      SELECT a.unit_id, a.arm, a.created_at,
        u.id AS uid, CASE WHEN u.id IS NULL THEN a.unit_id END AS did, COALESCE(u.id, d.user_id) AS acct
      FROM experiment_assignment a
      LEFT JOIN "user" u ON u.id = a.unit_id
      LEFT JOIN device d ON d.id = a.unit_id
      WHERE a.experiment = ${POST_GATE_EXPERIMENT} AND ${notAdmin}
    )
    SELECT p.arm,
      (SELECT count(*)::int FROM vote v WHERE NOT v.flagged AND COALESCE(v.source, '') <> 'seed'
        AND (v.user_id = p.acct OR (p.did IS NOT NULL AND v.device_id = p.did))) AS votes,
      EXISTS (SELECT 1 FROM analytics_event g WHERE g.name = 'post_gate_shown' AND (g.user_id = p.acct OR g.device_id = p.did)) AS reached,
      EXISTS (SELECT 1 FROM analytics_event g WHERE g.name = 'post_gate_posted' AND (g.user_id = p.acct OR g.device_id = p.did)) AS posted_after,
      (EXISTS (SELECT 1 FROM battle b WHERE b.author_id = p.acct AND b.created_at >= p.created_at)
        OR EXISTS (SELECT 1 FROM battle b JOIN "user" gu ON gu.id = b.author_id WHERE gu.guest_device_id = p.did)) AS posted_ever,
      EXISTS (SELECT 1 FROM "user" su WHERE su.id = p.acct AND su.email IS NOT NULL AND su.onboarded_at IS NOT NULL AND su.banned_at IS NULL) AS signed_up,
      EXISTS (SELECT 1 FROM analytics_event r WHERE r.name = 'session_start' AND (r.user_id = p.acct OR r.device_id = p.did)
        AND (r.created_at AT TIME ZONE 'America/New_York')::date > (p.created_at AT TIME ZONE 'America/New_York')::date) AS returned
    FROM p`);
  const people: PostGatePerson[] = [...rows].map((r) => ({
    arm: r.arm,
    votes: Number(r.votes),
    reachedWall: r.reached,
    postedAfter: r.posted_after,
    postedEver: r.posted_ever,
    signedUp: r.signed_up,
    returned: r.returned,
  }));
  const s = summarizePostGate(people);
  const [started] = await db.execute<{ at: string | null }>(sql`SELECT min(created_at)::text AS at FROM experiment_assignment WHERE experiment = ${POST_GATE_EXPERIMENT}`);
  return {
    ...s,
    pct: e.postGateTestPct,
    after: e.postGateAfter,
    startedAt: started?.at ?? null,
    pVotes: meansP(s.control.voteList, s.post.voteList),
    pPosted: twoProportionP(s.control.postedEver, s.control.people, s.post.postedEver, s.post.people),
    pReturned: twoProportionP(s.control.returned, s.control.people, s.post.returned, s.post.people),
    pSignedUp: twoProportionP(s.control.signedUp, s.control.people, s.post.signedUp, s.post.people),
  };
}
