/**
 * "Ask gate timing × email lock" test (Alex + Shimon, Dec 1 2026): the pure parts. Six equal groups, one per person
 * (account, else browser), crossing two questions:
 *   1. When does the "Post a question to continue voting" wall show? After 2 votes (as before), 3 or 4.
 *   2. After a guest posts, is "Get an email when the results are in?" optional (as before) or required? Required =
 *      the box can't be closed and no more votes go through until they give an email.
 * Bet: a later wall gets more votes without fewer questions posted, and a required email gets more sign-ups without
 * fewer questions. The test starts by itself at economy `gateEmailTestFrom` (New York time, YYYYMMDDHHmm; default
 * 202612012359 = Dec 1 2026 11:59 PM) so the day before stays clean baseline data; only people first seen after that
 * minute join. Tested in tests/unit/gate-email.test.ts.
 */
import { hashUnit } from "./ranking";
import { pickArm, type GateArm } from "./gate-test-rules";

export const GATE_EMAIL_EXPERIMENT = "gate_email_v1";
/**
 * `no_gate` (Shimon, Dec 5 2026) = "No question required", a recreation of Nov 25: no "post a question" wall at all,
 * and the sign-up gate split 50/50 wall / closable as on that day (`noGateSignupArm`). It takes economy
 * `gateEmailNoGatePct` (50%) of new people; the rest split among the wall groups still open.
 */
export const GATE_EMAIL_ARMS = ["g2_opt", "g2_req", "g3_opt", "g3_req", "g4_opt", "g4_req", "no_gate"] as const;
export type GateEmailArm = (typeof GATE_EMAIL_ARMS)[number];
/** The six "post a question" wall groups (wall after 2/3/4 × email optional/required). */
export const WALL_ARMS = GATE_EMAIL_ARMS.filter((a) => a !== "no_gate");
export const isNoGate = (arm: GateEmailArm | null | undefined) => arm === "no_gate";
/** The status quo group everything is compared against. */
export const GATE_EMAIL_CONTROL: GateEmailArm = "g2_opt";

export const isGateEmailArm = (s: string | null | undefined): s is GateEmailArm => !!s && (GATE_EMAIL_ARMS as readonly string[]).includes(s);

/**
 * "No question required" recreates Nov 25 2026 (Shimon, Dec 5): no post wall, and the sign-up gate as it was that day,
 * the Nov 24 sign-up gate test at 50/50: half the sign-up wall after `guestVoteLimit` (15) free votes (A), half a
 * closable dialog at 15 and every `softGateEvery` (5) after (B, keeps voting). `pct` = economy `noGateSoftPct`.
 * Same stable hash as that test, nothing saved, so the closed sign-up gate test's numbers stay as they were.
 */
export function noGateSignupArm(unitId: string, pct: number): GateArm {
  return pickArm(unitId, pct);
}

/** Votes before the "post a question" wall; 0 = no wall (no_gate). */
export const armAfter = (arm: GateEmailArm) => (isNoGate(arm) ? 0 : Number(arm.slice(1, 2)));
/** Is the email box after posting required (can't be closed)? */
export const armEmailRequired = (arm: GateEmailArm) => arm.endsWith("_req");
export const armLabel = (arm: GateEmailArm) =>
  isNoGate(arm) ? "No question required" : `Wall after ${armAfter(arm)} · email ${armEmailRequired(arm) ? "required" : "optional"}`;

/**
 * Groups still open to new people. Shimon, Dec 4 2026: the "email optional" groups stopped taking new people
 * (economy `gateEmailRequiredOnly` = 1), so newcomers split three ways among the "email required" groups; people
 * already in an optional group keep it.
 */
export function openGateEmailArms(requiredOnly: boolean): readonly GateEmailArm[] {
  return requiredOnly ? WALL_ARMS.filter(armEmailRequired) : WALL_ARMS;
}

/**
 * A newcomer's group: `noGatePct`% go to "No question required" (own hash, so the wall groups stay an even split),
 * the rest split equally among the open wall groups.
 */
export function assignGateEmailArm(unitId: string, a: { requiredOnly: boolean; noGatePct: number }): GateEmailArm {
  if (a.noGatePct >= 100 || (a.noGatePct > 0 && hashUnit(`nogate:${unitId}`) < a.noGatePct / 100)) return "no_gate";
  return pickGateEmailArm(unitId, openGateEmailArms(a.requiredOnly));
}

/** "Ways" the newcomers are split for the smallest open group: e.g. 50% no-gate + 3 wall groups → each wall group gets 1/6. */
export function splitWays(a: { requiredOnly: boolean; noGatePct: number }): number {
  const wall = openGateEmailArms(a.requiredOnly).length;
  const rest = Math.max(0, Math.min(100, a.noGatePct)) / 100;
  if (rest >= 1) return 1;
  return rest > 0 ? Math.max(wall / (1 - rest), 1 / rest) : wall;
}

/** Stable, equal split among `arms` (default: the six wall groups). */
export function pickGateEmailArm(unitId: string, arms: readonly GateEmailArm[] = WALL_ARMS): GateEmailArm {
  // FNV alone splits similar ids unevenly six ways, so its result is mixed once more (murmur3's finaliser).
  let h = Math.floor(hashUnit(`gate6:${unitId}`) * 0x100000000) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const i = Math.min(arms.length - 1, Math.floor((h / 0x100000000) * arms.length));
  return arms[i];
}

/** End-to-end runs pin a group with a marker in the browser id ("…gate6_g3_req…"); anything else stays out. */
export function e2eArm(unitId: string): GateEmailArm | null {
  const m = /gate6_(g[234]_(?:opt|req)|no_gate)/.exec(unitId);
  return m && isGateEmailArm(m[1]) ? m[1] : null;
}

/** Offset of New York from UTC at a moment, in minutes (−300 in winter, −240 in summer). */
function nyOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** YYYYMMDDHHmm (or YYYYMMDD = midnight) in New York time → the UTC moment. 0 or junk → null (test off). */
export function nyStart(n: number): Date | null {
  if (!n || n <= 0) return null;
  const s = String(Math.trunc(n));
  if (s.length !== 8 && s.length !== 12) return null;
  const [y, mo, d] = [Number(s.slice(0, 4)), Number(s.slice(4, 6)), Number(s.slice(6, 8))];
  const [h, mi] = s.length === 12 ? [Number(s.slice(8, 10)), Number(s.slice(10, 12))] : [0, 0];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // Use the offset that applies at (roughly) that moment; good on every day except the two DST switch hours.
  const off = nyOffsetMinutes(new Date(guess - 5 * 3600_000));
  return new Date(guess - off * 60_000);
}

/** Has the test started? */
export function gateEmailOn(from: number, now: Date): boolean {
  const start = nyStart(from);
  return !!start && now.getTime() >= start.getTime();
}

/**
 * Who may join: only people first seen at or after the start (a browser's first visit, or an account made then).
 * Everyone seen before keeps the old experience, so their numbers stay comparable with the baseline.
 */
export function canJoin(a: { firstSeen: Date | null; start: Date | null; now: Date }): boolean {
  if (!a.start || a.now.getTime() < a.start.getTime()) return false;
  // No device row yet = a brand-new browser.
  return !a.firstSeen || a.firstSeen.getTime() >= a.start.getTime();
}

/**
 * Before a new vote by a signed-out visitor: refuse it (EMAIL_REQUIRED) when they're in a "required" group and have
 * already posted. Signed-in people always have an email, so they're never stopped.
 */
export function emailLockDecision(a: { arm: GateEmailArm | null; signedIn: boolean; posted: boolean; exempt: boolean }): { allow: boolean } {
  if (!a.arm || !armEmailRequired(a.arm) || a.signedIn || a.exempt) return { allow: true };
  return { allow: !a.posted };
}

export type GateEmailPerson = {
  arm: GateEmailArm | "baseline";
  votes: number;
  /** Visits (session starts) since joining. */
  visits?: number;
  /** Saw the "post a question" wall. */
  sawWall: boolean;
  posted: boolean;
  /** Battles they posted since joining (a person can post more than one). */
  battles?: number;
  /** Signed up: an account with an email that finished onboarding (the Brain's sign-up rule). */
  signedUp?: boolean;
  /** Saw the email box after posting (required or optional). */
  sawEmail: boolean;
  /** Has an account with an email (gave it at any point). */
  gaveEmail: boolean;
  returned: boolean;
};

export type GateEmailArmStats = {
  /** Everyone in the group (visitors). */
  people: number;
  /** Visits (session starts) by those people. */
  visits: number;
  /** People with at least one vote. */
  voters: number;
  votes: number;
  sawWall: number;
  posted: number;
  battles: number;
  signedUp: number;
  sawEmail: number;
  gaveEmail: number;
  /** Saw the email box and never gave an email (left at the lock). */
  leftAtEmail: number;
  returned: number;
  voteList: number[];
};

export function armStats(people: GateEmailPerson[]): GateEmailArmStats {
  return {
    people: people.length,
    visits: people.reduce((t, p) => t + (p.visits ?? 0), 0),
    voters: people.filter((p) => p.votes > 0).length,
    votes: people.reduce((t, p) => t + p.votes, 0),
    sawWall: people.filter((p) => p.sawWall).length,
    posted: people.filter((p) => p.posted).length,
    battles: people.reduce((t, p) => t + (p.battles ?? (p.posted ? 1 : 0)), 0),
    signedUp: people.filter((p) => p.signedUp ?? p.gaveEmail).length,
    sawEmail: people.filter((p) => p.sawEmail).length,
    gaveEmail: people.filter((p) => p.gaveEmail).length,
    leftAtEmail: people.filter((p) => p.sawEmail && !p.gaveEmail).length,
    returned: people.filter((p) => p.returned).length,
    voteList: people.map((p) => p.votes),
  };
}

export function summarizeGateEmail(people: GateEmailPerson[]) {
  const arms = Object.fromEntries(GATE_EMAIL_ARMS.map((a) => [a, armStats(people.filter((p) => p.arm === a))])) as Record<GateEmailArm, GateEmailArmStats>;
  return {
    arms,
    baseline: armStats(people.filter((p) => p.arm === "baseline")),
  };
}

const Z = 1.96 + 0.84; // 95% confidence, 80% power

/**
 * People needed in EACH group to see a `rel` (e.g. 0.25 = 25%) change in an average, given the spread seen so far.
 * Null when there's nothing to go on yet.
 */
export function peopleForMean(values: number[], rel: number): number | null {
  if (values.length < 2 || rel <= 0) return null;
  const m = values.reduce((t, v) => t + v, 0) / values.length;
  if (m <= 0) return null;
  const variance = values.reduce((t, v) => t + (v - m) ** 2, 0) / (values.length - 1);
  return Math.ceil((2 * Z * Z * variance) / (rel * m) ** 2);
}

/** People needed in EACH group to see a `rel` change in a rate `p` (two-sided, 95% / 80%). */
export function peopleForRate(p: number, rel: number): number | null {
  if (!(p > 0 && p < 1) || rel <= 0) return null;
  const p2 = Math.min(0.999, p * (1 + rel));
  const pbar = (p + p2) / 2;
  return Math.ceil((Z * Z * 2 * pbar * (1 - pbar)) / (p2 - p) ** 2);
}

/**
 * Days to reach `need` people per group when `perDay` new people arrive in total and are split `groups` ways
 * (can be fractional: the smallest group's share is 1 / groups).
 */
export function daysNeeded(need: number | null, perDay: number, groups = WALL_ARMS.length): number | null {
  if (need == null || perDay <= 0) return null;
  return Math.ceil((need * groups) / perDay);
}

/** One group on the votes × battles × sign-ups trade-off. Rates are per person in the group. */
export type TradeoffRow = {
  key: GateEmailArm | "baseline";
  /** Visitors: everyone in the group. */
  people: number;
  visits: number;
  /** Votes per visitor (everyone in the group, voted or not). */
  votesPer: number | null;
  /** Votes per voter (only people who voted at least once). */
  votesPerVoter: number | null;
  /** Battles posted per 100 people. */
  battlesPer100: number | null;
  /** Share who signed up (gave an email and finished sign-up). */
  signupRate: number | null;
  /** Change vs the control group (wall after 2 · email optional), as a fraction; null for control/baseline or no data. */
  vsControl: { votes: number | null; voterVotes: number | null; battles: number | null; signups: number | null };
  /** No other group beats it on all three at once (only among groups with people). */
  frontier: boolean;
};

/**
 * Alex (Dec 2): every read of this test shows votes, battles and sign-ups side by side, so the trade-off between
 * a later wall (more votes), fewer battles, and a required email (more sign-ups) is visible at a glance.
 */
export function tradeoff(arms: Record<GateEmailArm, GateEmailArmStats>, baseline?: GateEmailArmStats): TradeoffRow[] {
  const base = (s: GateEmailArmStats) => ({
    people: s.people,
    visits: s.visits,
    votesPer: s.people ? s.votes / s.people : null,
    votesPerVoter: s.voters ? s.votes / s.voters : null,
    battlesPer100: s.people ? (100 * s.battles) / s.people : null,
    signupRate: s.people ? s.signedUp / s.people : null,
  });
  const c = base(arms[GATE_EMAIL_CONTROL]);
  const rel = (v: number | null, ref: number | null) => (v == null || ref == null || ref === 0 ? null : (v - ref) / ref);
  const rows = GATE_EMAIL_ARMS.map((a) => {
    const r = base(arms[a]);
    return {
      key: a,
      ...r,
      vsControl:
        a === GATE_EMAIL_CONTROL
          ? { votes: null, voterVotes: null, battles: null, signups: null }
          : { votes: rel(r.votesPer, c.votesPer), voterVotes: rel(r.votesPerVoter, c.votesPerVoter), battles: rel(r.battlesPer100, c.battlesPer100), signups: rel(r.signupRate, c.signupRate) },
      frontier: false,
    } as TradeoffRow;
  });
  const live = rows.filter((r) => r.people > 0);
  const val = (r: TradeoffRow) => [r.votesPer ?? 0, r.battlesPer100 ?? 0, r.signupRate ?? 0];
  for (const r of live) {
    const v = val(r);
    r.frontier = !live.some((o) => {
      if (o === r) return false;
      const w = val(o);
      return w.every((x, i) => x >= v[i]) && w.some((x, i) => x > v[i]);
    });
  }
  return baseline ? [{ key: "baseline", ...base(baseline), vsControl: { votes: null, voterVotes: null, battles: null, signups: null }, frontier: false }, ...rows] : rows;
}
