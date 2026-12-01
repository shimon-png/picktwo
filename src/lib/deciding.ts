/**
 * Homepage battle order (Alex, Dec 1 2026). Pure, so it is unit tested (tests/unit/deciding.test.ts).
 * - "Deciding right now" strip: a visitor who just posted sees their own battle at the very front ("that's a special
 *   feeling"), then the battles real people posted, newest first. Seeds only fill leftover slots.
 * - Hero carousel: real people's battles up front, newest first, then everything else, mixed 75% real / 25% seeds
 *   (3 real, 1 seed, …) for as long as real ones last. A returning visitor's voted battles are already gone from the feed,
 *   so they get the same mix of what's left.
 */
export const DECIDING_MAX = 8;
export const HERO_REAL_PER_SEED = 3; // 75% / 25%

type Item = { id: string; human?: boolean; createdAt?: string };

const newestFirst = <T extends Item>(xs: T[]) => [...xs].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

/**
 * own: the viewer's own open battles, newest first. feed: the ranked feed, featured battles removed.
 * Strip = own → real people's (newest first) → seeds, deduped, at most `max`. Seeds only join when there are more than
 * `plenty` battles (as before); the strip always has at least one card when the feed has any.
 */
export function pickDeciding<T extends Item>(own: T[], feed: T[], opts: { max?: number; plenty?: number } = {}): (T & { mine?: boolean })[] {
  const max = opts.max ?? DECIDING_MAX;
  const plenty = opts.plenty ?? 16;
  const out: (T & { mine?: boolean })[] = [];
  const taken = new Set<string>();
  const add = (b: T, mine = false) => {
    if (out.length >= max || taken.has(b.id)) return;
    taken.add(b.id);
    out.push(mine ? { ...b, mine: true } : b);
  };
  for (const b of own) add(b, true);
  for (const b of newestFirst(feed.filter((x) => x.human))) add(b);
  const seedCap = feed.length > plenty ? max : 1;
  for (const b of feed) if (out.length < seedCap) add(b);
  return out;
}

/**
 * Hero carousel order. feed: ranked feed, featured removed. ownIds: the viewer's own battles (not theirs to vote on).
 * shuffleSeeds randomises the seed order (PR 90: random, no repeats); tests pass identity.
 */
export function heroOrder<T extends Item>(feed: T[], ownIds: Set<string>, shuffleSeeds: (xs: T[]) => T[] = (xs) => xs, perSeed = HERO_REAL_PER_SEED): T[] {
  const list = feed.filter((b) => !ownIds.has(b.id));
  const real = newestFirst(list.filter((b) => b.human));
  const seeds = shuffleSeeds(list.filter((b) => !b.human));
  const out: T[] = [];
  let r = 0;
  let s = 0;
  while (r < real.length || s < seeds.length) {
    for (let k = 0; k < perSeed && r < real.length; k++) out.push(real[r++]);
    if (s < seeds.length) out.push(seeds[s++]);
  }
  return out;
}
