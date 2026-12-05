import { describe, expect, it } from "vitest";
import { normalizeLink } from "@/lib/links";

describe("normalizeLink", () => {
  it("adds https:// to bare addresses", () => {
    expect(normalizeLink("amazon.com/dp/B0123")).toBe("https://amazon.com/dp/B0123");
    expect(normalizeLink("  www.zara.com/us/dress ")).toBe("https://www.zara.com/us/dress");
    expect(normalizeLink("//example.com/a")).toBe("https://example.com/a");
  });
  it("keeps real http(s) links", () => {
    expect(normalizeLink("https://www.airbnb.com/rooms/1?x=1")).toBe("https://www.airbnb.com/rooms/1?x=1");
    expect(normalizeLink("http://example.com")).toBe("http://example.com/");
  });
  it("rejects things that aren't web links", () => {
    expect(normalizeLink("")).toBeNull();
    expect(normalizeLink("my sister's dress")).toBeNull();
    expect(normalizeLink("dress")).toBeNull();
    expect(normalizeLink("javascript:alert(1)")).toBeNull();
    expect(normalizeLink("ftp://example.com/file")).toBeNull();
  });
});
