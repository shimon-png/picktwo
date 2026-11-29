import { describe, expect, it } from "vitest";
import { isAnon, suggestAnon } from "@/lib/anon";

describe("isAnon", () => {
  it("is true only for tags.anon === true", () => {
    expect(isAnon({ anon: true })).toBe(true);
    expect(isAnon({ anon: false })).toBe(false);
    expect(isAnon({})).toBe(false);
    expect(isAnon(null)).toBe(false);
    expect(isAnon(undefined)).toBe(false);
  });
});

describe("suggestAnon", () => {
  it("ticks for touchy topics", () => {
    expect(suggestAnon({ title: "Which one?", topic: "couples" })).toBe(true);
    expect(suggestAnon({ title: "Which one?", topic: "family" })).toBe(true);
    expect(suggestAnon({ title: "Which one?", topic: "news" })).toBe(true);
  });
  it("leaves everyday topics unticked", () => {
    expect(suggestAnon({ title: "Blue or green sofa?", topic: "everyday" })).toBe(false);
    expect(suggestAnon({ title: "Tacos or sushi tonight?" })).toBe(false);
  });
  it("ticks for touchy words anywhere in the question, story or options", () => {
    expect(suggestAnon({ title: "My husband wants to skip Christmas at my mom's. Who's right?" })).toBe(true);
    expect(suggestAnon({ title: "Should I tell him?", context: "I think he's cheating" })).toBe(true);
    expect(suggestAnon({ title: "Which do I pay off first?", labels: ["Credit card debt", "Car loan"] })).toBe(true);
    expect(suggestAnon({ title: "Got laid off. Take the first offer?" })).toBe(true);
  });
  it("matches whole words only", () => {
    expect(suggestAnon({ title: "Expensive or cheap headphones?" })).toBe(false); // "ex" inside a word
    expect(suggestAnon({ title: "Sussex or Essex for a weekend?" })).toBe(false); // "sex" inside a word
  });
  it("does not tick on the word vote (this is a voting app)", () => {
    expect(suggestAnon({ title: "Help me vote: red or black dress?" })).toBe(false);
  });
});
