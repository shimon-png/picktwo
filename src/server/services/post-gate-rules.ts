/**
 * "Post a question to keep voting" A/B test (Shimon, Nov 30 2026): the pure parts. Group "post" must post a question
 * after `after` votes before voting on; group "control" sees nothing new. People who have ever posted are exempt.
 * Tested in tests/unit/post-gate.test.ts.
 */
import { hashUnit } from "./ranking";

export const POST_GATE_EXPERIMENT = "post_gate_v1";
export type PostGateArm = "control" | "post";

/** Stable group for a person (account id, or browser id for a guest). `pct` = share put in "post". */
export function pickPostArm(unitId: string, pct: number): PostGateArm {
  if (pct <= 0) return "control";
  if (pct >= 100) return "post";
  return hashUnit(`postgate:${unitId}`) < pct / 100 ? "post" : "control";
}

/**
 * Before a NEW vote: may it go through? `used` = votes already cast. `prompt` = after this vote the wall should show
 * (the vote that reaches `after`), so the pop-up comes right after the 2nd vote instead of on the 3rd tap.
 */
export function postGateDecision(a: { arm: PostGateArm; used: number; after: number; posted: boolean; exempt: boolean }): { allow: boolean; prompt: boolean } {
  if (a.arm !== "post" || a.posted || a.exempt || a.after <= 0) return { allow: true, prompt: false };
  if (a.used >= a.after) return { allow: false, prompt: true };
  return { allow: true, prompt: a.used + 1 >= a.after };
}

export type PostGatePerson = { arm: PostGateArm; votes: number; reachedWall: boolean; postedAfter: boolean; postedEver: boolean; signedUp: boolean; returned: boolean };

/** Per-group totals for the Brain. */
export function summarizePostGate(people: PostGatePerson[]) {
  const arm = (k: PostGateArm) => {
    const g = people.filter((p) => p.arm === k);
    return {
      people: g.length,
      votes: g.reduce((t, p) => t + p.votes, 0),
      reachedWall: g.filter((p) => p.reachedWall).length,
      postedAfter: g.filter((p) => p.postedAfter).length,
      postedEver: g.filter((p) => p.postedEver).length,
      signedUp: g.filter((p) => p.signedUp).length,
      returned: g.filter((p) => p.returned).length,
      voteList: g.map((p) => p.votes),
    };
  };
  return { control: arm("control"), post: arm("post") };
}
