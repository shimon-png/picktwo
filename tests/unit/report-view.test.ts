import { describe, expect, it } from "vitest";
import { accountKind, actionsFor } from "@/lib/report-view";

describe("accountKind", () => {
  it("spots seed posters by id", () => {
    expect(accountKind("seed_au_mx9e4aqq4T30Hkf0Io0T", false, false)).toBe("seed");
    expect(accountKind("seed_b3u_1", true, false)).toBe("seed");
  });
  it("tells guests, email-less and real accounts apart", () => {
    expect(accountKind("u1", false, true)).toBe("guest");
    expect(accountKind("u1", false, false)).toBe("no_email");
    expect(accountKind("u1", null, null)).toBe("no_email");
    expect(accountKind("u1", true, false)).toBe("real");
  });
});

describe("actionsFor", () => {
  it("gives profiles only ban + dismiss", () => {
    expect(actionsFor("USER").map((a) => a.action)).toEqual(["dismiss", "ban"]);
  });
  it("never offers delete on a comment and keeps all five for battles", () => {
    expect(actionsFor("REASON").map((a) => a.action)).not.toContain("delete");
    expect(actionsFor("BATTLE").map((a) => a.action)).toEqual(["approve", "hide", "delete", "ban", "dismiss"]);
  });
});
