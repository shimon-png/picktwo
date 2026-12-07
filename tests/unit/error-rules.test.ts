import { describe, expect, it } from "vitest";
import { alertReason, cleanMessage, fingerprint, isExpectedBlock, isFlowCode, isNotOurBug, isThirdPartyNoise, parsePriority, priorityRank, ruleExplanation, screenOf, shouldRecordServer, trendBadge } from "@/lib/error-rules";

describe("error rules", () => {
  it("records 5xx and validation, not flow answers", () => {
    expect(shouldRecordServer(500, "INTERNAL")).toBe(true);
    expect(shouldRecordServer(400, "VALIDATION")).toBe(true);
    expect(shouldRecordServer(401, "SIGNUP_REQUIRED")).toBe(false);
    expect(shouldRecordServer(429, "RATE_LIMITED")).toBe(false);
    expect(isFlowCode("POST_REQUIRED")).toBe(true);
    expect(isFlowCode("VALIDATION")).toBe(false);
  });
  it("cleans messages and keeps meaningful numbers", () => {
    expect(cleanMessage("Number must be less than or equal to 3600000")).toBe("Number must be less than or equal to 3600000");
    expect(cleanMessage("user a@b.com failed")).toBe("user <email> failed");
    expect(cleanMessage("battle 6f1c2a3b-1111-2222-3333-444455556666 gone")).toBe("battle <id> gone");
    expect(cleanMessage("tok abcdef1234567890xyz bad")).toBe("tok <id> bad");
    expect(cleanMessage("")).toBe("(no message)");
    // One problem for every battle, wherever the slug's digit is.
    expect(cleanMessage("Network error: POST /api/battles/mCfN0GFG/vote")).toBe("Network error: POST /api/battles/[id]/vote");
    expect(cleanMessage("Network error: POST /api/battles/[id]/vote")).toBe("Network error: POST /api/battles/[id]/vote");
    expect(cleanMessage("Network error: GET /api/feed")).toBe("Network error: GET /api/feed");
    expect(cleanMessage("x".repeat(500))).toHaveLength(300);
  });
  it("groups screens", () => {
    expect(screenOf("/b/ijFLNZnv?x=1")).toBe("/b/[id]");
    expect(screenOf("/vote")).toBe("/vote");
    expect(screenOf("/api/battles/abc123/vote")).toBe("/api/battles/[id]/vote");
    expect(screenOf("https://crowdpick.ai/u/bob")).toBe("/u/[id]");
    expect(screenOf("/ask/questions")).toBe("/ask/questions");
  });
  it("fingerprints the same problem the same way", () => {
    const a = fingerprint({ source: "server", kind: "api", code: "VALIDATION", message: "Bad x", path: "/b/aaa111" });
    const b = fingerprint({ source: "server", kind: "api", code: "VALIDATION", message: "Bad  x", path: "/b/bbb222" });
    const c = fingerprint({ source: "client", kind: "api", code: "VALIDATION", message: "Bad x", path: "/b/aaa111" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });
  it("alerts on new, reopened and spikes, with a cooldown", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    const recent = new Date("2026-11-30T11:30:00Z");
    const old = new Date("2026-11-30T10:00:00Z");
    expect(alertReason({ isNew: true, status: "NEW", lastAlertAt: null }, 1, now)).toBe("new");
    expect(alertReason({ isNew: false, status: "FIXED", lastAlertAt: recent }, 1, now)).toBe("reopened");
    expect(alertReason({ isNew: false, status: "NEW", lastAlertAt: old }, 5, now)).toBe("spike");
    expect(alertReason({ isNew: false, status: "NEW", lastAlertAt: recent }, 9, now)).toBeNull();
    expect(alertReason({ isNew: false, status: "NEW", lastAlertAt: old }, 4, now)).toBeNull();
    expect(alertReason({ isNew: false, status: "IGNORE", lastAlertAt: null }, 50, now)).toBeNull();
  });
  it("badges trends", () => {
    expect(trendBadge(2, 0)).toBe("normal");
    expect(trendBadge(6, 2)).toBe("rising");
    expect(trendBadge(30, 3)).toBe("spiking");
  });
});

describe("not our bug + explanations", () => {
  it("spots third-party scripts and the swear filter", () => {
    expect(isThirdPartyNoise("TypeError: undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')")).toBe(true);
    expect(isThirdPartyNoise("TypeError: Cannot set properties of undefined (setting 'selectedAddress')")).toBe(true);
    expect(isThirdPartyNoise("Script failed", "at chrome-extension://abc/inject.js:1:2")).toBe(true);
    expect(isThirdPartyNoise("TypeError: Cannot read properties of undefined (reading 'options')")).toBe(false);
    expect(isExpectedBlock("Error shown: Please keep it friendly — that text contains language we don't allow.")).toBe(true);
    expect(isNotOurBug("Request refused: Number must be less than or equal to 3600000")).toBe(false);
  });
  it("explains known problems by rule and ranks priorities", () => {
    const e = ruleExplanation({ title: "Screen crashed: TypeError: undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')" });
    expect(e?.priority).toBe("not_a_bug");
    expect(e?.what).toMatch(/wallet/);
    expect(ruleExplanation({ title: "Request refused: Expected string" })).toBeNull();
    expect(priorityRank("now")).toBeLessThan(priorityRank("soon"));
    expect(priorityRank(null)).toBeLessThan(priorityRank("later"));
    expect(priorityRank("later")).toBeLessThan(priorityRank("not_a_bug"));
    expect(parsePriority("bogus")).toBe("soon");
  });
  it("explains dropped connections without AI", () => {
    const x = ruleExplanation({ title: "Network error: POST /api/battles/[id]/vote" });
    expect(x?.priority).toBe("later");
    expect(x?.what).toContain("POST /api/battles/[id]/vote");
  });
  it("ignores browser extensions' messaging errors", () => {
    expect(isNotOurBug("Invalid call to runtime.sendMessage(). Tab not found.")).toBe(true);
    expect(isNotOurBug("Extension context invalidated.")).toBe(true);
    expect(isNotOurBug("Cannot read properties of undefined (reading 'votesA')")).toBe(false);
  });
});

describe("network blips (Dec 2 2026)", () => {
  it("retries reads, votes and skips only", async () => {
    const { isRetryable } = await import("@/lib/error-rules");
    expect(isRetryable("GET", "/api/me/paused-notices")).toBe(true);
    expect(isRetryable("POST", "/api/battles/mCfN0GFG/vote")).toBe(true);
    expect(isRetryable("POST", "/api/battles/mCfN0GFG/skip")).toBe(true);
    expect(isRetryable("POST", "/api/battles")).toBe(false);
    expect(isRetryable("POST", "/api/messages/alex")).toBe(false);
    expect(isRetryable("POST", "/api/post-gate")).toBe(false);
    expect(isRetryable("DELETE", "/api/battles/x/vote")).toBe(false);
  });
  it("treats Safari's hidden extension scripts as not our bug", () => {
    expect(isNotOurBug("undefined is not an object (evaluating 'response.innerHTML')", "@webkit-masked-url://hidden/:2:1234")).toBe(true);
    expect(isNotOurBug("Invalid call to runtime.sendMessage(). Tab not found.")).toBe(true);
    expect(isNotOurBug("Cannot read properties of undefined (reading 'x')", "at /_next/static/chunks/app.js:1:2")).toBe(false);
  });
});

describe("Dec 2 afternoon", () => {
  it("keeps route words in /api/me paths, still collapses ids", () => {
    expect(cleanMessage("Slow request (over 8s): GET /api/me/paused-notices")).toBe("Slow request (over 8s): GET /api/me/paused-notices");
    expect(cleanMessage("Network error: GET /api/battles/ijFLNZnv")).toBe("Network error: GET /api/battles/[id]");
    expect(cleanMessage("Network error: GET /api/u/ann_lee")).toBe("Network error: GET /api/u/[id]");
  });
  it("treats Microsoft link scanners as not our bug", () => {
    expect(isNotOurBug("Object Not Found Matching Id:1, MethodName:update, ParamCount:4")).toBe(true);
  });
});

describe("friendlyValidation", () => {
  it("turns zod's built-in text into a plain line naming the field", async () => {
    const { friendlyValidation } = await import("@/lib/error-rules");
    expect(friendlyValidation({ message: "String must contain at least 3 character(s)", path: ["title"] })).toBe("Your question needs at least 3 characters.");
    expect(friendlyValidation({ message: "String must contain at most 60 character(s)", path: ["options", 0, "label"] })).toBe("Each answer can be at most 60 characters.");
    expect(friendlyValidation({ message: "Required", path: ["foo"] })).toBe("That is missing.");
    expect(friendlyValidation({ message: "Expected string, received number", path: ["code"] })).toBe("Something in that didn't look right. Check it and try again.");
    expect(friendlyValidation(undefined)).toBe("Something in that didn't look right. Check it and try again.");
  });
  it("keeps messages we wrote ourselves", async () => {
    const { friendlyValidation } = await import("@/lib/error-rules");
    expect(friendlyValidation({ message: "Give this option a name", path: ["options", 0, "label"] })).toBe("Give this option a name");
  });
});

describe("dropped page stream (Dec 6 2026)", () => {
  it("spots React's cut-off stream, nothing else", async () => {
    const { isDroppedStream } = await import("@/lib/error-rules");
    expect(isDroppedStream("Connection closed.")).toBe(true);
    expect(isDroppedStream("Connection closed")).toBe(true);
    expect(isDroppedStream("Failed to fetch RSC payload for https://crowdpick.ai/vote")).toBe(true);
    expect(isDroppedStream("Cannot read properties of null (reading 'parentNode')")).toBe(false);
    expect(isDroppedStream(undefined)).toBe(false);
  });
});
