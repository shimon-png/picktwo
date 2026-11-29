/**
 * "Post anonymously" (Alex, Nov 29 2026; strategy doc "Getting people to ask Crowd Pick their Reddit questions").
 * The battle keeps its real poster in `battle.author_id`, so every owner flow (results, close the loop, emails,
 * delete, repost, Your battles) works as usual. `battle.tags.anon = true` hides who posted it everywhere else:
 * cards, the battle page, profiles, outcome notices and the follow boost all show "Anonymous" instead.
 * Pure helpers, tested in tests/unit/anon.test.ts.
 */

export const ANON_NAME = "Anonymous";

export function isAnon(tags: { anon?: boolean } | null | undefined): boolean {
  return tags?.anon === true;
}

/** Topics (lib/topics.ts) where we tick "Post anonymously" for the poster by default. */
const TOUCHY_TOPICS = new Set(["couples", "family", "news"]);

/**
 * Words that suggest a question people would only ask with a throwaway account: sex, cheating, breakups,
 * mental health, money trouble, family politics. Whole words only, case-insensitive.
 */
const TOUCHY_WORDS =
  /\b(sex|sexual|cheat(s|ed|ing|er)?|affair|divorc(e|ed|ing)|separat(e|ed|ing|ion)|ex|exes|boyfriend|girlfriend|husband|wife|marriage|married|in-?laws?|mother-in-law|therapy|therapist|depress(ed|ion)|anxiety|pregnan(t|cy)|miscarriage|abortion|debt|broke|bankrupt(cy)?|fired|laid off|layoffs?|salary|politic(s|al)|trump|republican|democrat|religio(n|us)|jealous|toxic|abuse|addict(ion|ed)?|drunk|porn)\b/i;

/** Should the composer pre-tick "Post anonymously"? True for touchy topics or touchy words in the question. */
export function suggestAnon(input: { title?: string; context?: string; labels?: string[]; topic?: string | null }): boolean {
  if (input.topic && TOUCHY_TOPICS.has(input.topic)) return true;
  const text = [input.title, input.context, ...(input.labels ?? [])].filter(Boolean).join(" ");
  return TOUCHY_WORDS.test(text);
}
