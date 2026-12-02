import { describe, expect, it } from "vitest";
import {
  GATE_EMAIL_ARMS,
  armAfter,
  armEmailRequired,
  canJoin,
  daysNeeded,
  e2eArm,
  emailLockDecision,
  gateEmailOn,
  median,
  nyStart,
  peopleForMean,
  peopleForRate,
  pickGateEmailArm,
  summarizeGateEmail,
  tradeoff,
} from "@/server/services/gate-email-rules";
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
  it("six groups: wall after 2/3/4 × email optional/required", () => {
    expect(GATE_EMAIL_ARMS.map(armAfter)).toEqual([2, 2, 3, 3, 4, 4]);
    expect(GATE_EMAIL_ARMS.map(armEmailRequired)).toEqual([false, true, false, true, false, true]);
  });
  it("splits roughly equally and stays put", () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 12000; i++) {
      const a = pickGateEmailArm(`dev_${i}`);
      n[a] = (n[a] ?? 0) + 1;
    }
    for (const a of GATE_EMAIL_ARMS) expect(n[a]).toBeGreaterThan(1700);
    expect(pickGateEmailArm("abc")).toBe(pickGateEmailArm("abc"));
  });
  it("e2e marker pins a group", () => {
    expect(e2eArm("e2e_gate6_g3_req_1")).toBe("g3_req");
    expect(e2eArm("e2e_postgate_1")).toBeNull();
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
});

describe("gate timing × email lock: median and past the wall", () => {
  const p = (arm: "g3_opt" | "baseline", votes: number) => ({ arm, votes, sawWall: true, posted: false, sawEmail: false, gaveEmail: false, returned: false });
  it("median ignores one heavy voter; past the wall uses each group's own wall", () => {
    expect(median([])).toBeNull();
    expect(median([3, 70, 3])).toBe(3);
    expect(median([2, 4, 3, 1])).toBe(2.5);
    const s = summarizeGateEmail([p("g3_opt", 3), p("g3_opt", 3), p("g3_opt", 70), p("g3_opt", 0), p("baseline", 2), p("baseline", 3)]);
    const rows = tradeoff(s.arms, s.baseline);
    const g3 = rows.find((r) => r.key === "g3_opt")!;
    expect(g3.votesPer).toBe(19);
    expect(g3.votesMedian).toBe(3);
    expect(g3.pastWall).toBe(0.25);
    const b = rows.find((r) => r.key === "baseline")!;
    expect(b.pastWall).toBe(0.5);
    expect(rows.find((r) => r.key === "g2_req")!.votesMedian).toBeNull();
  });
});
