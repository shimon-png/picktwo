import { describe, expect, it } from "vitest";
import { clarityEventFor, isPrivatePath } from "@/lib/clarity";
import { clarityWho } from "@/server/clarity-who";

describe("Clarity", () => {
  it("never records private screens", () => {
    for (const p of ["/ask", "/ask/abc", "/ask/questions?x=1", "/messages", "/messages/bob", "/settings", "/admin/brain", "/ADMIN"]) expect(isPrivatePath(p)).toBe(true);
  });
  it("records the public funnel", () => {
    for (const p of ["/", "/vote", "/post", "/you", "/signin", "/signup/finish", "/b/abc", "/asking", "/adminx", "/u/messages"]) expect(isPrivatePath(p)).toBe(false);
    expect(isPrivatePath(null)).toBe(false);
  });
  it("forwards step events, not noise", () => {
    expect(clarityEventFor("signup_gate_shown")).toBe("signup_gate_shown");
    expect(clarityEventFor("page_view")).toBeNull();
    expect(clarityEventFor("session_start")).toBeNull();
  });
  it("tags guests by a hash, never the raw device id", () => {
    expect(clarityWho("u1", "dev")).toBe("u1");
    const g = clarityWho(null, "device-123");
    expect(g).toMatch(/^g_[0-9a-f]{12}$/);
    expect(g).not.toContain("device-123");
    expect(clarityWho(null, "device-123")).toBe(g);
    expect(clarityWho(null, null)).toBe("anon");
  });
});
