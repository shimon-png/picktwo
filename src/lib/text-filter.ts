/**
 * Word filter (Dec 2 2026, Alex): slurs written in disguise ("/\/igger", "n i g g e r", "nіgger" with a Cyrillic і)
 * slipped past the plain `obscenity` matcher. Text is now checked several ways:
 *
 *   1. as typed (the `obscenity` English list with its own leetspeak rules),
 *   2. normalized: accents dropped, look-alike letters from other alphabets turned into Latin (Cyrillic і → i),
 *      symbol letters turned back (/\/ → n, \/\/ → w, |< → k), digits and symbols read as letters (1 ! | → i,
 *      3 → e, 4 @ → a, 0 → o, 5 $ → s, 7 + → t, 9 6 → g, 8 → b), invisible characters removed,
 *   3. joined: dots, dashes, stars and the like between letters removed ("n.i.g-g*e*r") and runs of single
 *      letters glued ("n i g g e r"),
 *   4. squashed (letters only, no spaces) for a short list of slurs that never appear inside ordinary words or
 *      across word breaks, after removing the few real words that contain them ("snigger").
 *
 * Every version goes through `obscenity` plus `EXTRA_SLURS` (slurs `obscenity` doesn't know), matched as whole
 * words so "spicy", "gooky" or "raccoon" stay fine. Pure: no I/O, unit tested in tests/unit/text-filter.test.ts.
 */
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** Letters drawn with slashes, bars and brackets. Longest first so /\/\ (m) wins over /\/ (n). */
const SYMBOL_LETTERS: [string, string][] = [
  ["|\\/|", "m"],
  ["/\\/\\", "m"],
  ["/v\\", "m"],
  ["\\/\\/", "w"],
  ["|\\|", "n"],
  ["/\\/", "n"],
  ["|\\/", "n"],
  ["/\\", "a"],
  ["\\/", "v"],
  ["|_|", "u"],
  ["|<", "k"],
  ["|{", "k"],
  ["|(", "k"],
  ["|3", "b"],
  ["|)", "d"],
  ["()", "o"],
  ["[]", "o"],
  ["|-|", "h"],
  ["}{", "h"],
  ["ph", "f"],
];

/** Look-alike letters from other alphabets, always read as the Latin letter. */
const HOMOGLYPHS: Record<string, string> = {
  // Cyrillic
  а: "a", в: "b", е: "e", ё: "e", з: "3", і: "i", ї: "i", ј: "j", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c",
  т: "t", у: "y", х: "x", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", ɡ: "g", г: "r", п: "n", и: "n", л: "n", ц: "u", ч: "y", ь: "b",
  // Greek
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", γ: "y", μ: "u",
  // Latin oddities that don't decompose
  ı: "i", ł: "l", ø: "o", đ: "d", ħ: "h", ŧ: "t", ß: "ss", æ: "ae", œ: "oe", ɢ: "g", ɪ: "i", ɴ: "n", ʀ: "r", ꜱ: "s",
};

/**
 * Digits and symbols read as letters, only inside a word with at least two real letters ("n1gg3r", "g00k", "f@g"),
 * so prices and counts stay numbers ("600k", "$150k", "A | B").
 */
const LEET: Record<string, string> = {
  "1": "i", "!": "i", "|": "i", "¡": "i", "3": "e", "€": "e", "4": "a", "@": "a", "0": "o", "5": "s", $: "s", "§": "s",
  "7": "t", "+": "t", "9": "g", "6": "g", "8": "b", "2": "z", "¢": "c", "(": "c", "<": "c", "©": "c", "®": "r",
};

const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯︀-️﻿]/g;

/** Accents off, compatibility forms folded (ｎ → n, 𝐧 → n), invisible characters out, lower case. */
function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").replace(INVISIBLE, "").toLowerCase();
}

/** Step 2: symbols and look-alikes back to letters. Spaces and other punctuation are left in place. */
export function normalizeText(text: string): string {
  let s = fold(text);
  for (const [from, to] of SYMBOL_LETTERS) s = s.split(from).join(to);
  let out = "";
  for (const ch of s) out += HOMOGLYPHS[ch] ?? ch;
  return out.replace(/\S+/g, (tok) => ((tok.match(/\p{L}/gu)?.length ?? 0) >= 2 ? [...tok].map((ch) => LEET[ch] ?? ch).join("") : tok));
}

/** Step 3: punctuation between letters out ("n.i.g-g*a"), and runs of single letters glued ("n i g g a"). */
export function joinText(normalized: string): string {
  const noInner = normalized.replace(/(?<=\p{L})[^\p{L}\p{N}\s]+(?=\p{L})/gu, "");
  // Glue a run of 3+ one-letter "words": "n i g g a" → "nigga"; "I a m" stays separate only if shorter.
  return noInner.replace(/(?<![\p{L}\p{N}])\p{L}(?:[\s._\-*~'"`]+\p{L}(?![\p{L}\p{N}])){2,}/gu, (m) => m.replace(/[^\p{L}]/gu, ""));
}

/** Real words that contain a squashed slur. Removed before the squashed check. */
const SQUASH_SAFE = /snigger\w*|niggard\w*|\bspick and span\b/g;

/**
 * Slurs checked with every space removed. Only ones that never turn up inside or across ordinary English words
 * (the double g matters: "Niger", "mini garden" and "sofa got" stay fine).
 */
const SQUASHED_SLURS = /n+i+gg+(?:e+r+|a+h?|u+h+|a+z+)|f+a+gg+o+t+/;

/** Slurs `obscenity` misses, as whole words (plurals ok). Repeated letters are allowed ("spiiic"). */
const EXTRA_SLURS = new RegExp(
  "\\b(?:" +
    [
      "n+i+gg+(?:e+r+|a+h?|u+h+|a+z+)s?",
      "s+p+i+c+s?",
      "w+e+t+b+a+c+k+s?",
      "b+e+a+n+e+r+s?",
      "g+o+o+k+s?",
      "k+y+k+e+s?",
      "r+a+g+h+e+a+d+s?",
      "t+o+w+e+l+h+e+a+d+s?",
      "z+i+p+p+e+r+h+e+a+d+s?",
      "j+i+g+a+b+o+o+s?",
      "p+i+c+k+a+n+i+n+n+(?:y|i+e+s)",
      "p+o+r+c+h+ ?m+o+n+k+e+y+s?",
      "s+a+n+d+ ?n+i+g+g+e+r+s?",
      "c+a+m+e+l+ ?j+o+c+k+e+y+s?",
      "g+o+l+l+i+w+o+g+s?",
      "s+h+e+m+a+l+e+s?",
    ].join("|") +
    ")\\b",
);

/** Every version of the text that gets checked. */
export function textVariants(text: string): string[] {
  const norm = normalizeText(text);
  const joined = joinText(norm);
  return [...new Set([text, fold(text), norm, joined])];
}

/** True if the text contains abusive language (slurs, swearing on the `obscenity` list), however it is disguised. */
export function isAbusiveText(text: string | undefined | null): boolean {
  if (!text) return false;
  for (const v of textVariants(text)) {
    if (matcher.hasMatch(v) || EXTRA_SLURS.test(v)) return true;
  }
  const squashed = joinText(normalizeText(text)).replace(SQUASH_SAFE, " ").replace(/[^\p{L}]/gu, "");
  return SQUASHED_SLURS.test(squashed);
}
