import { describe, expect, it } from "vitest";
import { battleJsonLd, battlePath, isIndexable, jsonLdString, resultsPublic, seoDescription, seoTitle, seoWords, slugFromParam, verdictLine } from "@/lib/seo";

describe("readable battle links", () => {
  it("turns a title into words", () => {
    expect(seoWords("Is it cheating if he still texts his ex?")).toBe("is-it-cheating-if-he-still-texts-his-ex");
    expect(seoWords("Café or brunch spot — who's right?!")).toBe("cafe-or-brunch-spot-whos-right");
    expect(seoWords("🙂🙂")).toBe("");
  });
  it("cuts long titles on a word boundary", () => {
    const w = seoWords("My boyfriend wants to move across the country for a job and I just started a new one here, what should we do?");
    expect(w.length).toBeLessThanOrEqual(70);
    expect(w.endsWith("-")).toBe(false);
    expect("my boyfriend wants to move across the country for a job and i just started".replace(/ /g, "-").startsWith(w)).toBe(true);
  });
  it("builds the path and reads the slug back", () => {
    expect(battlePath("ijFLNZnv", "Fair or not fair?")).toBe("/b/ijFLNZnv-fair-or-not-fair");
    expect(battlePath("ijFLNZnv", "?!")).toBe("/b/ijFLNZnv");
    expect(slugFromParam("ijFLNZnv-fair-or-not-fair")).toBe("ijFLNZnv");
    expect(slugFromParam("ijFLNZnv")).toBe("ijFLNZnv");
    expect(slugFromParam("ijFLNZnv-%E2%9C%93")).toBe("ijFLNZnv");
    expect(slugFromParam("%E0%A4%A")).toBe("%E0%A4%A");
  });
});

describe("what gets indexed", () => {
  const ok = { visibility: "PUBLIC", status: "CLOSED", askingPreset: false, realVotes: 10 };
  it("closed public battles with enough real votes", () => {
    expect(resultsPublic({ status: "CLOSED" })).toBe(true);
    expect(resultsPublic({ status: "OPEN" })).toBe(false);
    expect(isIndexable(ok, 10)).toBe(true);
  });
  it("everything else stays out", () => {
    expect(isIndexable({ ...ok, realVotes: 9 }, 10)).toBe(false);
    expect(isIndexable({ ...ok, status: "OPEN" }, 10)).toBe(false);
    expect(isIndexable({ ...ok, status: "PAUSED" }, 10)).toBe(false);
    expect(isIndexable({ ...ok, visibility: "LINK_ONLY" }, 10)).toBe(false);
    expect(isIndexable({ ...ok, askingPreset: true }, 10)).toBe(false);
    expect(isIndexable({ ...ok, realVotes: 0 }, 0)).toBe(false);
  });
});

describe("titles and descriptions", () => {
  const r = { a: 68, b: 32, total: 1240 };
  it("puts the verdict in the title", () => {
    expect(verdictLine(r, "Not fair", "Fair")).toBe("1,240 votes: 68% said Not fair");
    expect(verdictLine({ a: 30, b: 70, total: 10 }, "A", "B")).toBe("10 votes: 70% said B");
    expect(verdictLine({ a: 50, b: 50, total: 2 }, "A", "B")).toBe("2 votes: split 50/50");
    expect(seoTitle("Who's right?", { r, A: "Me", B: "Him" })).toBe("Who's right? (1,240 votes: 68% said Me)");
    expect(seoTitle("Who's right?", null)).toBe("Who's right?");
  });
  it("keeps descriptions under 160 characters", () => {
    expect(seoDescription({ A: "Yes", B: "No", context: null, r })).toBe("1,240 people voted: 68% Yes, 32% No. See why they picked it.");
    expect(seoDescription({ A: "Yes", B: "No", context: null, r: null })).toBe("Yes or No? Tap to vote — it takes one second.");
    const long = seoDescription({ A: "Yes", B: "No", context: "word ".repeat(80), r });
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("structured data", () => {
  const base = {
    url: "https://x.ai/b/abc-q",
    siteUrl: "https://x.ai",
    title: "Q?",
    context: "Some story",
    createdAt: "2026-11-20T00:00:00.000Z",
    author: { name: "Mia", handle: "mia1", anon: false },
    A: "Yes",
    B: "No",
    results: { a: 60, b: 40, total: 20 },
    outcome: null,
    reasons: [
      { text: "low", by: "A guest", side: "B" as const, at: "2026-11-21T00:00:00.000Z", helpful: 0 },
      { text: "top", by: "A crowdpick voter", side: "A" as const, at: "2026-11-21T00:00:00.000Z", helpful: 3 },
    ],
    images: [],
  };
  it("is a DiscussionForumPosting with reasons as comments, best first", () => {
    const ld = battleJsonLd(base) as { "@type": string; author: { name: string; url?: string }; comment: { text: string }[] };
    expect(ld["@type"]).toBe("DiscussionForumPosting");
    expect(ld.author).toEqual({ "@type": "Person", name: "Mia", url: "https://x.ai/u/mia1" });
    expect(ld.comment.map((c) => c.text)).toEqual(["Yes: top", "No: low"]);
  });
  it("keeps anonymous posters anonymous", () => {
    const ld = battleJsonLd({ ...base, author: { name: "Mia", handle: "mia1", anon: true } }) as { author: { name: string; url?: string } };
    expect(ld.author).toEqual({ "@type": "Person", name: "Anonymous" });
  });
  it("adds what happened", () => {
    const ld = battleJsonLd({ ...base, outcome: { chosen: "B", note: "Glad I did.", reportedAt: "2026-11-25T00:00:00.000Z" } }) as { text: string; dateModified: string };
    expect(ld.text).toContain("What happened: went with No. Glad I did.");
    expect(ld.dateModified).toBe("2026-11-25T00:00:00.000Z");
  });
  it("can't break out of the script tag", () => {
    expect(jsonLdString({ t: "</script><script>" })).not.toContain("</script>");
  });
});
