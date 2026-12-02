import { describe, expect, it } from "vitest";
import { isAbusiveText, joinText, normalizeText } from "@/lib/text-filter";

// Built from pieces so the repo doesn't spell slurs out in plain text.
const N = "nig" + "ger";
const NA = "nig" + "ga";
const F = "fag" + "got";

describe("normalizeText", () => {
  it("turns symbol letters back into letters", () => {
    expect(normalizeText("/\\/ice")).toBe("nice");
    expect(normalizeText("|\\|ice")).toBe("nice");
    expect(normalizeText("\\/\\/ow")).toBe("wow");
    expect(normalizeText("|<ind")).toBe("kind");
  });
  it("reads look-alike letters from other alphabets as Latin", () => {
    expect(normalizeText("nіce")).toBe("nice"); // Cyrillic і
    expect(normalizeText("ｎｉｃｅ")).toBe("nice");
    expect(normalizeText("níçe")).toBe("nice");
    expect(normalizeText("n​ice")).toBe("nice");
  });
  it("reads digits as letters only inside words, never in prices or counts", () => {
    expect(normalizeText("n1c3")).toBe("nice");
    expect(normalizeText("earning 600k a year")).toBe("earning 600k a year");
    expect(normalizeText("$150k")).toBe("$150k");
    expect(normalizeText("A | B")).toBe("a | b");
  });
});

describe("joinText", () => {
  it("drops punctuation between letters and glues spaced-out letters", () => {
    expect(joinText("n.i.c.e")).toBe("nice");
    expect(joinText("n i c e one")).toBe("nice one");
    expect(joinText("plan a or b")).toBe("plan a or b");
  });
});

describe("isAbusiveText", () => {
  it("blocks the battle that got through (both answers were /\\/igger)", () => {
    expect(isAbusiveText("/\\/" + N.slice(1))).toBe(true);
  });
  it("blocks slurs however they are disguised", () => {
    const disguised = [
      N,
      N.toUpperCase(),
      "|\\|" + N.slice(1),
      "/\\/" + NA.slice(1),
      N.split("").join(" "),
      N.split("").join("."),
      NA.split("").join("-"),
      "nіgger", // Cyrillic і
      "n​" + N.slice(1), // zero-width space
      "𝐧𝐢𝐠𝐠𝐞𝐫",
      "ni gg er",
      "n1gg3r",
      "niiiggggerrr",
      F,
      "f@gg0t",
      "sp1c",
      "w e t b a c k",
      "g00k",
      "beaners",
      "t0welhead",
      `Should I text him back? ${N}`,
    ];
    for (const t of disguised) expect(isAbusiveText(t), t).toBe(true);
  });
  it("keeps ordinary words and sentences fine (Scunthorpe problem)", () => {
    const fine = [
      "Should I text him back?",
      "Niger",
      "Nigeria",
      "mini garden",
      "My sofa got ruined",
      "snigger",
      "sniggering at the back",
      "earning 600k a year",
      "$150k salary or remote job?",
      "Scunthorpe",
      "spicy",
      "raccoon",
      "Maine Coon",
      "savvy",
      "alpha",
      "Plan A or B",
      "my wet back after the rain",
      "sky kept",
      "2nd date",
      "Option A: stay",
      "assassin",
      "class",
      "cocktail",
      "Ex-boyfriend wants to be friends. Fair?",
      "I'm 5 months in and he hasn't met my parents",
      "",
    ];
    for (const t of fine) expect(isAbusiveText(t), t).toBe(false);
  });
  it("handles empty input", () => {
    expect(isAbusiveText(null)).toBe(false);
    expect(isAbusiveText(undefined)).toBe(false);
  });
});
