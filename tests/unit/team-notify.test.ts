import { describe, expect, it } from "vitest";
import { battleEmail, DEFAULT_TEAM_EMAIL, signupEmail, teamEmail } from "@/lib/team-notify";

describe("team inbox notices", () => {
  it("goes to info@ by default, can be moved or turned off", () => {
    expect(teamEmail(undefined)).toBe(DEFAULT_TEAM_EMAIL);
    expect(teamEmail("ops@example.com")).toBe("ops@example.com");
    expect(teamEmail("")).toBeNull();
  });

  it("sign-up: who, source, votes, link; no email address", () => {
    const m = signupEmail({ handle: "mia4859", at: "Dec 1, 9:00 AM New York time", source: "X campaign (ads)", votesBefore: 12, sex: "Woman", ageRange: "25–34", journeyUrl: "https://crowdpick.ai/admin/journey/person/u1" });
    expect(m.subject).toBe("[crowdpick] New sign-up: @mia4859");
    expect(m.text).toContain("Came from: X campaign (ads)");
    expect(m.text).toContain("Votes before signing up: 12");
    expect(m.text).toContain("About: Woman · 25–34");
    expect(m.text).not.toContain("@crowdpick.ai");
  });

  it("battle: question, story, options, anonymity, review flag, escapes html", () => {
    const m = battleEmail({
      title: "Trampoline or <pool>?",
      context: "Three kids",
      a: "Trampoline",
      b: "Pool",
      photos: 0,
      poster: "Anonymous",
      anon: true,
      how: "quick form",
      inReview: true,
      at: "Dec 1",
      battleUrl: "https://crowdpick.ai/b/x",
      moderateUrl: "https://crowdpick.ai/admin/low-content",
    });
    expect(m.subject).toBe("[crowdpick] New battle (held for review): Trampoline or <pool>?");
    expect(m.text).toContain("Story: Three kids");
    expect(m.text).toContain("Posted by: Anonymous (posted anonymously)");
    expect(m.html).toContain("Trampoline or &lt;pool&gt;?");
    expect(m.html).not.toContain("<pool>");
  });
});
