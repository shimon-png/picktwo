import { describe, expect, it } from "vitest";
import {
  GATE_EMAIL_ARMS,
  WALL_ARMS,
  armAfter,
  armLabel,
  assignGateEmailArm,
  noGateSignupArm,
  splitWays,
  armEmailRequired,
  canJoin,
  daysNeeded,
  e2eArm,
  emailLockDecision,
  gateEmailOn,
  nyStart,
  peopleForMean,
  peopleForRate,
  openGateEmailArms,
  pickGateEmailArm,
  summarizeGateEmail,
  tradeoff,
} from "@/server/services/gate-email-rules";
import { postGateDecision } from "@/server/services/post-gate-rules";
import { ECONOMY_DEFAULTS } from "@/lib/constants";

describe("gate timing × email lock: start time", () => {
  it("default starts Dec 1 2026 11:59 PM New York = 04:59 UTC Dec 2", () => {
    expect(ECONOMY_DEFAULTS.gateEmailTestFrom).toBe(202612012359);
    expect(nyStart(202612012359)?.toISOString()).toBe("2026-12-02T04:59:00.000Z");
  });
  it("is off before the minute and on from it", () => {
    expect(gateEmailOn(202612012359, new Date("2026-12-02T04:58:59Z"))).toBe(false);
    expect(gateEmailOn(202612012359, new Date("2026-12-01T20:55:00Z"))).toBe(false);
    expect(gateEmailOn(202612012359, new Date("2026-12-02T04:59:00Z"))).toBe(true);
  });
  it("handles summer time, plain days, 0 and junk", () => {
    expect(nyStart(202607041200)?.toISOString()).toBe("2026-07-04T16:00:00.000Z");
    expect(nyStart(20261202)?.toISOString()).toBe("2026-12-02T05:00:00.000Z");
    expect(nyStart(0)).toBeNull();
    expect(nyStart(2026120)).toBeNull();
    expect(gateEmailOn(0, new Date())).toBe(false);
  });
});

describe("who joins", () => {
  const start = nyStart(202612012359)!;
  const after = new Date(start.getTime() + 3600_000);
  it("only people first seen from the start", () => {
    expect(canJoin({ firstSeen: new Date(start.getTime() - 1000), start, now: after })).toBe(false);
    expect(canJoin({ firstSeen: new Date(start.getTime() + 1000), start, now: after })).toBe(true);
    expect(canJoin({ firstSeen: null, start, now: after })).toBe(true);
  });
  it("nobody before the start", () => {
    expect(canJoin({ firstSeen: null, start, now: new Date(start.getTime() - 1) })).toBe(false);
    expect(canJoin({ firstSeen: null, start: null, now: after })).toBe(false);
  });
});

describe("groups", () => {
  it("six wall groups (after 2/3/4 × email optional/required) plus no question required", () => {
    expect(GATE_EMAIL_ARMS.map(armAfter)).toEqual([2, 2, 3, 3, 4, 4, 0]);
    expect(GATE_EMAIL_ARMS.map(armEmailRequired)).toEqual([false, true, false, true, false, true, false]);
    expect(WALL_ARMS).toHaveLength(6);
    expect(armLabel("no_gate")).toBe("No question required");
  });
  it("no question required: never shows the post wall and never locks for an email", () => {
    for (let used = 0; used < 50; used++) expect(postGateDecision({ arm: "post", used, after: armAfter("no_gate"), posted: false, exempt: false })).toEqual({ allow: true, prompt: false });
    expect(emailLockDecision({ arm: "no_gate", signedIn: false, posted: true, exempt: false }).allow).toBe(true);
  });
  it("no question required: everyone must sign up by default; noGateSoftPct can give a share the closable dialog", () => {
    expect(ECONOMY_DEFAULTS.noGateSoftPct).toBe(0);
    expect(noGateSignupArm("abc", ECONOMY_DEFAULTS.noGateSoftPct)).toBe("control");
    const n = { control: 0, soft: 0 };
    for (let i = 0; i < 10000; i++) n[noGateSignupArm(`dev_${i}`, 50)]++;
    expect(n.soft).toBeGreaterThan(4700);
    expect(n.control).toBeGreaterThan(4700);
    expect(noGateSignupArm("abc", 50)).toBe(noGateSignupArm("abc", 50));
    expect(noGateSignupArm("abc", 0)).toBe("control");
  });
  it("half of new people get no question required, the rest split evenly among the open wall groups", () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 12000; i++) {
      const a = assignGateEmailArm(`dev_${i}`, { requiredOnly: true, noGatePct: 50 });
      n[a] = (n[a] ?? 0) + 1;
    }
    expect(Object.keys(n).sort()).toEqual(["g2_req", "g3_req", "g4_req", "no_gate"]);
    expect(n.no_gate).toBeGreaterThan(5700);
    expect(n.no_gate).toBeLessThan(6300);
    for (const a of ["g2_req", "g3_req", "g4_req"]) expect(n[a]).toBeGreaterThan(1800);
    expect(assignGateEmailArm("abc", { requiredOnly: true, noGatePct: 50 })).toBe(assignGateEmailArm("abc", { requiredOnly: true, noGatePct: 50 }));
    expect(assignGateEmailArm("abc", { requiredOnly: true, noGatePct: 0 })).not.toBe("no_gate");
    expect(assignGateEmailArm("abc", { requiredOnly: true, noGatePct: 100 })).toBe("no_gate");
    expect(ECONOMY_DEFAULTS.gateEmailNoGatePct).toBe(50);
  });
  it("splits roughly equally and stays put", () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 12000; i++) {
      const a = pickGateEmailArm(`dev_${i}`);
      n[a] = (n[a] ?? 0) + 1;
    }
    for (const a of WALL_ARMS) expect(n[a]).toBeGreaterThan(1700);
    expect(n.no_gate).toBeUndefined();
    expect(pickGateEmailArm("abc")).toBe(pickGateEmailArm("abc"));
  });
  it("required-only: new people split three ways among the email-required groups", () => {
    const open = openGateEmailArms(true);
    expect(open).toEqual(["g2_req", "g3_req", "g4_req"]);
    expect(openGateEmailArms(false)).toEqual(WALL_ARMS);
    const n: Record<string, number> = {};
    for (let i = 0; i < 12000; i++) {
      const a = pickGateEmailArm(`dev_${i}`, open);
      n[a] = (n[a] ?? 0) + 1;
    }
    expect(Object.keys(n).sort()).toEqual(["g2_req", "g3_req", "g4_req"]);
    for (const a of open) expect(n[a]).toBeGreaterThan(3600);
  });
  it("e2e marker pins a group", () => {
    expect(e2eArm("e2e_gate6_g3_req_1")).toBe("g3_req");
    expect(e2eArm("e2e_postgate_1")).toBeNull();
    expect(e2eArm("e2e_gate6_no_gate_1")).toBe("no_gate");
  });
});

describe("email lock", () => {
  it("stops a guest in a required group once they've posted", () => {
    expect(emailLockDecision({ arm: "g3_req", signedIn: false, posted: true, exempt: false }).allow).toBe(false);
    expect(emailLockDecision({ arm: "g3_req", signedIn: false, posted: false, exempt: false }).allow).toBe(true);
  });
  it("never stops optional groups, signed-in people, Pickbot quick battles or people outside the test", () => {
    expect(emailLockDecision({ arm: "g3_opt", signedIn: false, posted: true, exempt: false }).allow).toBe(true);
    expect(emailLockDecision({ arm: "g2_req", signedIn: true, posted: true, exempt: false }).allow).toBe(true);
    expect(emailLockDecision({ arm: "g2_req", signedIn: false, posted: true, exempt: true }).allow).toBe(true);
    expect(emailLockDecision({ arm: null, signedIn: false, posted: true, exempt: false }).allow).toBe(true);
  });
});

describe("readout", () => {
  it("counts per group and the drop-off at the email box", () => {
    const s = summarizeGateEmail([
      { arm: "g2_req", votes: 3, sawWall: true, posted: true, sawEmail: true, gaveEmail: false, returned: false },
      { arm: "g2_req", votes: 6, sawWall: true, posted: true, sawEmail: true, gaveEmail: true, returned: true },
      { arm: "baseline", votes: 1, sawWall: false, posted: false, sawEmail: false, gaveEmail: false, returned: false },
    ]);
    expect(s.arms.g2_req).toMatchObject({ people: 2, votes: 9, posted: 2, sawEmail: 2, gaveEmail: 1, leftAtEmail: 1, returned: 1 });
    expect(s.arms.g4_opt.people).toBe(0);
    expect(s.baseline.people).toBe(1);
  });
  it("sample size and days", () => {
    // 10% → 15% needs ~690 per group
    expect(peopleForRate(0.1, 0.5)).toBeGreaterThan(600);
    expect(peopleForRate(0.1, 0.5)).toBeLessThan(800);
    expect(peopleForMean([0, 0, 2, 4, 10, 20], 0.25)).toBeGreaterThan(100);
    expect(peopleForMean([1], 0.25)).toBeNull();
    expect(daysNeeded(700, 300)).toBe(14);
    expect(daysNeeded(null, 300)).toBeNull();
    // 50% no question required + three wall groups: each wall group gets 1/6 of newcomers
    expect(splitWays({ requiredOnly: true, noGatePct: 50 })).toBe(6);
    expect(splitWays({ requiredOnly: true, noGatePct: 0 })).toBe(3);
    expect(splitWays({ requiredOnly: false, noGatePct: 0 })).toBe(6);
  });
});

describe("votes × battles × sign-ups trade-off", () => {
  const person = (arm: "g2_opt" | "g3_opt" | "g4_req", votes: number, battles: number, signedUp: boolean) => ({
    arm,
    votes,
    sawWall: true,
    posted: battles > 0,
    battles,
    signedUp,
    sawEmail: battles > 0,
    gaveEmail: signedUp,
    returned: false,
  });
  it("puts all three side by side with changes vs control and marks the best trade-offs", () => {
    const s = summarizeGateEmail([
      person("g2_opt", 2, 1, false),
      person("g2_opt", 4, 0, true),
      person("g3_opt", 6, 1, false),
      person("g3_opt", 8, 1, false),
      person("g4_req", 1, 0, false),
      person("g4_req", 1, 0, false),
    ]);
    const rows = tradeoff(s.arms, s.baseline);
    const c = rows.find((r) => r.key === "g2_opt")!;
    const g3 = rows.find((r) => r.key === "g3_opt")!;
    const g4 = rows.find((r) => r.key === "g4_req")!;
    expect(rows[0].key).toBe("baseline");
    expect(c).toMatchObject({ people: 2, votesPer: 3, battlesPer100: 50, signupRate: 0.5 });
    expect(g3.vsControl.votes).toBeCloseTo(1.333, 2);
    expect(g3.vsControl.battles).toBeCloseTo(1, 5);
    expect(g3.vsControl.signups).toBe(-1);
    // g3 wins votes + battles, control wins sign-ups: both on the frontier; g4_req loses on all three.
    expect(g3.frontier).toBe(true);
    expect(c.frontier).toBe(true);
    expect(g4.frontier).toBe(false);
    // Empty groups are never "best".
    expect(rows.find((r) => r.key === "g2_req")!.frontier).toBe(false);
  });

  it("counts visits, votes per visitor (everyone) and votes per voter (only people who voted)", () => {
    const s = summarizeGateEmail([
      { ...person("g2_opt", 6, 0, false), visits: 3 },
      { ...person("g2_opt", 0, 0, false), visits: 1 },
      { ...person("g3_opt", 4, 0, false), visits: 2 },
      { ...person("g3_opt", 4, 0, false) },
    ]);
    expect(s.arms.g2_opt).toMatchObject({ people: 2, visits: 4, voters: 1, votes: 6 });
    const rows = tradeoff(s.arms);
    const c = rows.find((r) => r.key === "g2_opt")!;
    const g3 = rows.find((r) => r.key === "g3_opt")!;
    expect(c).toMatchObject({ visits: 4, votesPer: 3, votesPerVoter: 6 });
    expect(g3).toMatchObject({ visits: 2, votesPer: 4, votesPerVoter: 4 });
    expect(g3.vsControl.votes).toBeCloseTo(1 / 3, 5);
    expect(g3.vsControl.voterVotes).toBeCloseTo(-1 / 3, 5);
    expect(rows.find((r) => r.key === "g2_req")!.votesPerVoter).toBeNull();
  });
});
