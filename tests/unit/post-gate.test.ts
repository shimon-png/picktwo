import { describe, expect, it } from "vitest";
import { pickPostArm, postGateDecision, summarizePostGate } from "@/server/services/post-gate-rules";

describe("post-to-keep-voting test", () => {
  it("splits people about evenly and stably", () => {
    let post = 0;
    for (let i = 0; i < 4000; i++) if (pickPostArm(`d_${i}`, 50) === "post") post++;
    expect(post).toBeGreaterThan(1800);
    expect(post).toBeLessThan(2200);
    expect(pickPostArm("abc", 50)).toBe(pickPostArm("abc", 50));
    expect(pickPostArm("abc", 0)).toBe("control");
    expect(pickPostArm("abc", 100)).toBe("post");
  });
  it("lets the first 2 votes through, prompts on the 2nd, blocks the 3rd", () => {
    const d = (used: number) => postGateDecision({ arm: "post", used, after: 2, posted: false, exempt: false });
    expect(d(0)).toEqual({ allow: true, prompt: false });
    expect(d(1)).toEqual({ allow: true, prompt: true });
    expect(d(2)).toEqual({ allow: false, prompt: true });
    expect(d(9)).toEqual({ allow: false, prompt: true });
  });
  it("never blocks control, past posters, exempt votes or when off", () => {
    expect(postGateDecision({ arm: "control", used: 5, after: 2, posted: false, exempt: false }).allow).toBe(true);
    expect(postGateDecision({ arm: "post", used: 5, after: 2, posted: true, exempt: false }).allow).toBe(true);
    expect(postGateDecision({ arm: "post", used: 5, after: 2, posted: false, exempt: true }).allow).toBe(true);
    expect(postGateDecision({ arm: "post", used: 5, after: 0, posted: false, exempt: false }).allow).toBe(true);
  });
  it("summarizes per group", () => {
    const s = summarizePostGate([
      { arm: "post", votes: 2, reachedWall: true, postedAfter: true, postedEver: true, signedUp: false, returned: true },
      { arm: "post", votes: 2, reachedWall: true, postedAfter: false, postedEver: false, signedUp: false, returned: false },
      { arm: "control", votes: 7, reachedWall: false, postedAfter: false, postedEver: false, signedUp: true, returned: true },
    ]);
    expect(s.post).toMatchObject({ people: 2, votes: 4, reachedWall: 2, postedAfter: 1, returned: 1 });
    expect(s.control).toMatchObject({ people: 1, votes: 7, signedUp: 1, voteList: [7] });
  });
});
