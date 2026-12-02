/**
 * First cards (Shimon, Dec 2 2026): the battles a brand-new visitor sees first are the ones new visitors are most
 * likely to vote on, and after that real people's battles are mixed with battles that get votes. Pure, so it is unit
 * tested (tests/unit/first-cards.test.ts). Data comes from services/first-cards.ts; the deck (services/feed.ts) and the
 * homepage hero (lib/deciding.ts) use it.
 *
 * "First-timer vote rate" for a battle on one surface = of the new visitors (a guest browser in its first 24 hours)
 * who saw it (deck: as one of their first 3 cards; hero: on the homepage), the share who voted on it there. Leaving
 * without a vote counts as a miss. Few views → pulled toward a fallback: the battle's general deck vote rate, scaled to
 * how first-timers vote (deck), or its deck first-timer rate scaled to the hero (hero).
 */
import { hashUnit } from "./ranking";

export type Seen = { seen: number; voted: number };

/** Share of all first-timer views that became a vote; `fallback` with fewer than `min` views. */
export function baseRate(rows: Iterable<Seen>, fallback: number, min = 50): number {
  let s = 0, v = 0;
  for (const r of rows) {
    s += Math.max(0, r.seen);
    v += Math.max(0, Math.min(r.seen, r.voted));
  }
  return s >= min ? v / s : fallback;
}

/** Smoothed rate: (voted + prior·k) / (seen + k), so `k` views count as much as the prior. */
export function smoothRate(x: Seen | undefined, prior: number, k: number): number {
  const s = Math.max(0, x?.seen ?? 0);
  const v = Math.max(0, Math.min(s, x?.voted ?? 0));
  const kk = Math.max(1, k);
  return (v + prior * kk) / (s + kk);
}

const clampRatio = (r: number) => (Number.isFinite(r) ? Math.min(4, Math.max(0.25, r)) : 1);

/**
 * Deck first-timer rate. `general` = the battle's smoothed vote-vs-skip rate from every deck decision, `avgGeneral` =
 * the average one: a battle people vote on twice as often in general starts from twice the first-timer base.
 */
export function deckFirstRate(x: Seen | undefined, a: { base: number; general: number; avgGeneral: number; k: number }): number {
  const prior = a.base * clampRatio(a.avgGeneral > 0 ? a.general / a.avgGeneral : 1);
  return smoothRate(x, Math.min(1, prior), a.k);
}

/** Hero first-timer rate: own hero data, pulled toward the battle's deck first-timer rate scaled to the hero base. */
export function heroFirstRate(x: Seen | undefined, a: { base: number; deckRate: number; deckBase: number; k: number }): number {
  const prior = a.base * clampRatio(a.deckBase > 0 ? a.deckRate / a.deckBase : 1);
  return smoothRate(x, Math.min(1, prior), a.k);
}

/**
 * Top `pool` by `rate` (ties: keep the incoming order), then `show` of them in a random order that is stable for one
 * `seed` (a browser and day), so a reload doesn't reshuffle but different visitors spread over the whole pool.
 */
export function pickFirst<T>(items: T[], rate: (x: T) => number, key: (x: T) => string, seed: string, pool = 5, show = 3): T[] {
  if (!(show > 0) || !(pool > 0)) return [];
  const top = items
    .map((x, i) => ({ x, i, r: rate(x) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .slice(0, Math.max(pool, show));
  return top
    .map((t) => ({ x: t.x, h: hashUnit(`first:${seed}:${key(t.x)}`) }))
    .sort((a, b) => a.h - b.h)
    .slice(0, show)
    .map((t) => t.x);
}

/**
 * Mix two lanes: each slot takes the next real person's battle with probability `realShare`, else the next battle
 * from the "gets votes" lane; random per slot but stable for one `seed`. When one lane runs out the other fills in.
 */
export function mixLanes<T>(real: T[], likely: T[], realShare: number, seed: string, limit = Infinity): T[] {
  const out: T[] = [];
  let r = 0, l = 0;
  const share = Math.min(1, Math.max(0, realShare));
  while (out.length < limit && (r < real.length || l < likely.length)) {
    const wantReal = hashUnit(`mix:${seed}:${out.length}`) < share;
    if ((wantReal && r < real.length) || l >= likely.length) out.push(real[r++]);
    else out.push(likely[l++]);
  }
  return out;
}
