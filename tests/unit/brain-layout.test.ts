import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, DEFAULT_ORDER, moveBlock, normalizeLayout, swapBlocks, togglePin } from "@/lib/brain-layout";

describe("brain layout", () => {
  it("cleans saved values", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ order: ["funnel", "x", "funnel", "day"], pinned: ["nope"] })).toEqual({ order: ["funnel", "live", "retention", "day", "signupvotes", "pageviews", "demovotes", "votesperhour", "focus", "tiles"], pinned: [] });
    // A block added later lands after the block it follows by default.
    expect(normalizeLayout({ order: ["live", "tiles", "day", "funnel"] }).order).toEqual(["live", "retention", "tiles", "day", "signupvotes", "pageviews", "demovotes", "votesperhour", "focus", "funnel"]);
    // Pins are always first.
    expect(normalizeLayout({ order: DEFAULT_ORDER, pinned: ["funnel"] }).order[0]).toBe("funnel");
  });
  it("pins to the top and unpins below the pins", () => {
    const a = togglePin(DEFAULT_LAYOUT, "tiles");
    expect(a).toEqual({ order: ["tiles", "day", "signupvotes", "pageviews", "demovotes", "votesperhour", "focus", "funnel", "live", "retention"], pinned: ["tiles"] });
    const b = togglePin(a, "live");
    expect(b.order.slice(0, 2)).toEqual(["live", "tiles"]);
    const c = togglePin(b, "live");
    expect(c).toEqual({ order: ["tiles", "live", "day", "signupvotes", "pageviews", "demovotes", "votesperhour", "focus", "funnel", "retention"], pinned: ["tiles"] });
  });
  it("swaps places and carries the pinned slot", () => {
    expect(swapBlocks(DEFAULT_LAYOUT, "day", "tiles").order).toEqual(["tiles", "signupvotes", "pageviews", "demovotes", "votesperhour", "focus", "day", "funnel", "live", "retention"]);
    const pinned = togglePin(DEFAULT_LAYOUT, "focus");
    const s = swapBlocks(pinned, "focus", "live");
    expect(s.order[0]).toBe("live");
    expect(s.pinned).toEqual(["live"]);
    expect(swapBlocks(DEFAULT_LAYOUT, "day", "day")).toBe(DEFAULT_LAYOUT);
  });
  it("moves one step", () => {
    expect(moveBlock(DEFAULT_LAYOUT, "signupvotes", -1).order.slice(0, 2)).toEqual(["signupvotes", "day"]);
    expect(moveBlock(DEFAULT_LAYOUT, "day", -1)).toBe(DEFAULT_LAYOUT);
  });
});
