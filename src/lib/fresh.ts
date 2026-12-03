/**
 * Fresh battles: faster first votes (Shimon, Dec 3 2026). Pure rules, tested in tests/unit/fresh.test.ts.
 *
 * Three things for a real person's new battle, tested against a 20% holdout of battles (economy `freshHoldoutPct`):
 *  1. Early states: a low count reads "First 3 votes in. Results usually settle around 20." instead of a bare "3 votes".
 *  2. Deck boost: in its first `freshBoostHours`, while under `freshBoostVotes` votes, it goes near the top of everyone's
 *     Vote deck (up to `freshBoostSlots` such battles per deck load).
 *  3. AI prediction: Claude guesses the split when it's posted; shown, clearly labelled as a guess, next to the real
 *     result while there are fewer than `freshTarget` votes.
 * Each battle's group is stamped once at posting (`battle.tags.fresh.arm`, from a hash of its slug), so changing the
 * holdout % later never moves old battles between groups. Battles posted before this have no stamp and no features.
 */

export type FreshArm = "on" | "holdout";
export type FreshTag = { arm: FreshArm };
/** What the browser gets for a battle in the "on" group (absent for holdout / unstamped battles). */
export type FreshInfo = { target: number; prediction: { a: number } | null };

/** FNV-1a 32-bit → [0, 1). Same as ranking.ts `hashUnit`, here so the browser-safe rules don't import server code. */
function unit(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

/** The battle's group, from its slug (known before the row exists). */
export function freshArm(slug: string, holdoutPct: number): FreshArm {
  if (holdoutPct <= 0) return "on";
  if (holdoutPct >= 100) return "holdout";
  return unit(`fresh:${slug}`) < holdoutPct / 100 ? "holdout" : "on";
}

export function isFreshOn(tags: { fresh?: FreshTag } | null | undefined): boolean {
  return tags?.fresh?.arm === "on";
}

/** The early-state line, or null once the count is at the target (then the plain count is enough). */
export function earlyLine(total: number, target: number, owner = false): string | null {
  if (target <= 0 || total >= target) return null;
  if (total <= 0) return owner ? `Your battle is live. Results usually settle around ${target} votes.` : `Be the first to weigh in. Results usually settle around ${target} votes.`;
  if (total === 1) return `First vote in. Results usually settle around ${target}.`;
  return `First ${total} votes in. Results usually settle around ${target}.`;
}

/** "Pickbot guessed ~70% would pick Fair" for the side it expects to win; null without a prediction. */
export function predictionLine(prediction: { a: number } | null | undefined, labelA: string, labelB: string): string | null {
  if (!prediction || !Number.isFinite(prediction.a)) return null;
  const a = Math.round(prediction.a);
  const [pct, label] = a >= 50 ? [a, labelA] : [100 - a, labelB];
  return `Pickbot guessed ~${pct}% would pick ${label}`;
}

/** The AI's answer → a share for A in 5–95 (never a sure thing), or null when it didn't give a number. */
export function parsePrediction(raw: unknown): number | null {
  const v = typeof raw === "object" && raw ? (raw as { a?: unknown }).a : raw;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return null;
  const pct = n > 0 && n < 1 ? n * 100 : n;
  if (pct < 0 || pct > 100) return null;
  return Math.min(95, Math.max(5, Math.round(pct)));
}

export type FreshCandidate = { id: string; human: boolean; on: boolean; createdAt: Date; votes: number };

/**
 * Battles that get the deck boost: real people's, in the "on" group, posted under `hours` ago, under `maxVotes` votes.
 * Fewest votes first (they need it most), then newest. At most `slots`.
 */
export function freshBoostPick<T extends FreshCandidate>(cands: T[], o: { now: Date; hours: number; maxVotes: number; slots: number }): T[] {
  if (o.slots <= 0 || o.hours <= 0) return [];
  const since = o.now.getTime() - o.hours * 3600_000;
  return cands
    .filter((c) => c.human && c.on && c.createdAt.getTime() > since && c.votes < o.maxVotes)
    .sort((a, b) => a.votes - b.votes || b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, o.slots);
}

/** Puts the boosted battles right after the first `keep` cards (featured, first cards), dropping their old place. */
export function placeFresh<T>(picked: T[], fresh: T[], keep: number, limit: number): T[] {
  if (!fresh.length) return picked;
  const set = new Set(fresh);
  const rest = picked.filter((p) => !set.has(p));
  const head = rest.slice(0, Math.min(keep, rest.length));
  return [...head, ...fresh, ...rest.slice(head.length)].slice(0, limit);
}
