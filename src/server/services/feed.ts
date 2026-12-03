import { and, desc, eq, gt, inArray, notInArray, sql, or } from "drizzle-orm";
import { db } from "../db";
import { battles, users, votes, follows, blocks, outcomes, type User } from "../db/schema";
import { getEconomy } from "./config";
import { openLoopCountsFor } from "./points";
import { priorityFactor } from "./priority";
import { firstCardStats } from "./first-cards";
import { baseRate, deckFirstRate, heroFirstRate, mixLanes, pickFirst } from "./first-cards-rules";
import { feedScore, tieredPick, diversify, shuffleFactor, shuffleSeed, engagementFactor, inHoldout, skipFactor, averagePickRate, hotFactor, gapFactor, isGenericPhoto, genericFactor, pickOpener, pickRate, type ViewerProfile } from "./ranking";
import { missingAxesFor } from "./taste-profile";
import { battleAxes } from "@/lib/taste-profile";
import { friendIds, hydrateCards, type BattleCard } from "./battles";
import { isAnon } from "@/lib/anon";
import { matchesTarget } from "./targeting";
import { isHumanBattle } from "@/lib/auto-seed";
import { freshBoostPick, isFreshOn, placeFresh } from "@/lib/fresh";
import { activeMindTopic } from "./mind";
import { mindFactor } from "@/lib/mind";
import { MIX, countTopics, topicOf, type DeckTopic, type TopicId } from "@/lib/topics";

export type FeedItem = BattleCard & { score: number; topic?: TopicId; arm?: "engine" | "holdout"; featured?: boolean; human?: boolean; opener?: boolean; firstPick?: boolean; firstRate?: number; heroRate?: number; pickRate?: number; debug?: Record<string, number> };

export async function getFeed(viewer: { user: User | null; deviceId: string | null }, opts: { limit?: number; debug?: boolean; topic?: DeckTopic; hero?: boolean } = {}) {
  return (await getDeck(viewer, opts)).items;
}

/**
 * The ranked deck, optionally narrowed to one topic (lib/topics.ts, the topics A/B test), plus how many battles are
 * left for this viewer in each topic (before the topic filter).
 */
export async function getDeck(
  viewer: { user: User | null; deviceId: string | null },
  opts: { limit?: number; debug?: boolean; topic?: DeckTopic; hero?: boolean } = {},
): Promise<{ items: FeedItem[]; counts: Record<TopicId, number> }> {
  const limit = opts.limit ?? 20;
  const economy = await getEconomy();
  const now = new Date();
  const user = viewer.user;

  const seenCond = user
    ? sql`NOT EXISTS (SELECT 1 FROM vote v WHERE v.battle_id = ${battles.id} AND (v.user_id = ${user.id}${viewer.deviceId ? sql` OR v.device_id = ${viewer.deviceId}` : sql``}))
       AND NOT EXISTS (SELECT 1 FROM skip s WHERE s.battle_id = ${battles.id} AND (s.user_id = ${user.id}${viewer.deviceId ? sql` OR s.device_id = ${viewer.deviceId}` : sql``}))`
    : viewer.deviceId
      ? // Signed out: this device's votes/skips, plus those of an account it was linked to (merged on sign-in).
        sql`NOT EXISTS (SELECT 1 FROM vote v WHERE v.battle_id = ${battles.id} AND (v.device_id = ${viewer.deviceId} OR v.user_id = (SELECT d.user_id FROM device d WHERE d.id = ${viewer.deviceId})))
         AND NOT EXISTS (SELECT 1 FROM skip s WHERE s.battle_id = ${battles.id} AND (s.device_id = ${viewer.deviceId} OR s.user_id = (SELECT d.user_id FROM device d WHERE d.id = ${viewer.deviceId})))`
      : sql`true`;

  const friends = user ? await friendIds(user.id) : new Set<string>();
  const followed = user
    ? new Set((await db.select({ id: follows.followingId }).from(follows).where(eq(follows.followerId, user.id))).map((r) => r.id))
    : new Set<string>();
  const blocked = user
    ? (await db.select({ id: blocks.blockedId }).from(blocks).where(eq(blocks.blockerId, user.id))).map((r) => r.id)
    : [];

  const visibilityCond =
    friends.size > 0
      ? or(eq(battles.visibility, "PUBLIC"), and(eq(battles.visibility, "FRIENDS"), inArray(battles.authorId, [...friends])))
      : eq(battles.visibility, "PUBLIC");

  const allRows = await db
    .select({
      b: battles,
      authorHandle: users.handle,
      authorName: users.name,
      authorImage: users.image,
      authorCountry: users.country,
      authorKidAges: users.kidAges,
      authorPP: users.ppBalance,
      authorHasEmail: sql<boolean>`${users.email} IS NOT NULL`,
      authorIsGuest: sql<boolean>`${users.guestDeviceId} IS NOT NULL`,
      oChosen: outcomes.chosen,
      oThumb: outcomes.thumb,
      oNote: outcomes.note,
      photos: sql<number>`(SELECT count(o.image_url)::int FROM "option" o WHERE o.battle_id = ${battles.id})`,
    })
    .from(battles)
    .innerJoin(users, eq(users.id, battles.authorId))
    .leftJoin(outcomes, eq(outcomes.battleId, battles.id))
    .where(
      and(
        eq(battles.status, "OPEN"),
        gt(battles.deadline, now),
        gt(battles.createdAt, new Date(now.getTime() - 7 * 86400_000)),
        visibilityCond,
        user ? sql`${battles.authorId} <> ${user.id}` : sql`true`,
        // Nor a question this browser posted as a guest (hidden guest account, post-to-keep-voting wall).
        viewer.deviceId ? sql`${users.guestDeviceId} IS DISTINCT FROM ${viewer.deviceId}` : sql`true`,
        // Your own Pickbot crowd questions (posted as @askedviapickbot) aren't yours to vote on.
        user ? sql`NOT EXISTS (SELECT 1 FROM pickbot_thread pt WHERE pt.battle_id = ${battles.id} AND pt.user_id = ${user.id})` : sql`true`,
        blocked.length ? notInArray(battles.authorId, blocked) : sql`true`,
        sql`${users.bannedAt} IS NULL`,
        // "People like you are asking" preset battles (lib/asking.ts) only show through their card.
        sql`(${battles.tags}->>'askingPreset') IS NULL`,
        seenCond,
      ),
    )
    // Real people's battles first, so the 500 cap never cuts one off when there's lots of seed content.
    .orderBy(
      sql`CASE WHEN ${battles.id} NOT LIKE 'seed\_%' AND (${users.email} IS NOT NULL OR ${users.guestDeviceId} IS NOT NULL OR COALESCE((${battles.tags}->>'pickbot')::boolean, false)) THEN 0 ELSE 1 END`,
      desc(battles.createdAt),
    )
    .limit(500);
  // "Target a specific group": only viewers whose profile matches see a targeted battle in the deck.
  const targeted = allRows.filter((r) => matchesTarget(r.b.tags?.target, user));
  // Topics (lib/topics.ts): every battle has one; a chosen topic narrows the deck, the counts cover them all.
  const topicById = new Map(targeted.map((r) => [r.b.id, topicOf({ title: r.b.title, context: r.b.context, tags: r.b.tags })]));
  const counts = countTopics([...topicById.values()]);
  const topic = opts.topic ?? MIX;
  const rows = topic === MIX ? targeted : targeted.filter((r) => topicById.get(r.b.id) === topic);

  // Viewer profile
  const profile: ViewerProfile = { categoryShare: {}, kidAges: user?.kidAges ?? [], country: user?.country ?? null };
  if (user) {
    const recent = await db
      .select({ categoryId: battles.categoryId })
      .from(votes)
      .innerJoin(battles, eq(battles.id, votes.battleId))
      .where(eq(votes.userId, user.id))
      .orderBy(desc(votes.createdAt))
      .limit(100);
    for (const r of recent) profile.categoryShare[r.categoryId] = (profile.categoryShare[r.categoryId] ?? 0) + 1 / recent.length;
  }

  // Random order per viewer (stable for the day) so everyone doesn't see the same sequence.
  const viewerKey = user?.id ?? viewer.deviceId ?? crypto.randomUUID();
  const seed = shuffleSeed(viewerKey, now);
  // Data brain Phase 3: rank by engagement too, except for a stable holdout group (the comparison for lift).
  const arm: "engine" | "holdout" = inHoldout(viewerKey, economy.engagementHoldoutPct) ? "holdout" : "engine";
  const eWeight = arm === "engine" ? economy.engagementWeight : 0;
  // Vote deck decisions per battle (votes made in the deck vs skips), for the skip signal.
  const sWeight = arm === "engine" ? economy.skipWeight : 0;
  // Someone who hasn't voted or skipped anything yet gets the first cards (Shimon, Dec 2 2026), or the older single
  // opener when first cards are off (engine arm only).
  const undecided = arm === "engine" && (economy.firstCardsOn > 0 || economy.openerOn > 0) && !(await hasDecided(viewer));
  const wantFirst = undecided && economy.firstCardsOn > 0;
  const wantOpener = undecided && !wantFirst && economy.openerOn > 0;
  // First-timer vote rates: for the first cards, the "gets votes" lane of a new visitor's deck, and the homepage hero.
  const wantFirstRates = wantFirst || !!opts.hero;
  const wantRates = !!sWeight || wantOpener || wantFirstRates || economy.skipRescueAfter > 0;
  const [decisions, firstStats] = await Promise.all([
    wantRates ? deckDecisions(rows.map((r) => r.b.id)) : new Map<string, { votes: number; skips: number }>(),
    wantFirstRates ? firstCardStats() : null,
  ]);
  const avgPick = averagePickRate([...decisions.values()]);
  const deckBase = firstStats ? baseRate(firstStats.deck.values(), 0.3) : 0;
  const heroBase = firstStats ? baseRate(firstStats.hero.values(), 0.15) : 0;
  const k = economy.firstCardsMinSeen;
  const rateOf = (id: string) => {
    if (!firstStats) return { deck: 0, hero: 0 };
    const d = decisions.get(id);
    const deck = deckFirstRate(firstStats.deck.get(id), { base: deckBase, general: pickRate(d?.votes ?? 0, d?.skips ?? 0, avgPick), avgGeneral: avgPick, k });
    return { deck, hero: heroFirstRate(firstStats.hero.get(id), { base: heroBase, deckRate: deck, deckBase, k }) };
  };
  const [loops, mind, hot, missing] = await Promise.all([
    openLoopCountsFor([...new Set(rows.map((r) => r.b.authorId))], economy),
    activeMindTopic(viewer),
    // Alex, Nov 27 2026: after real people's battles, the hottest battles and the ones that fill out the taste profile.
    economy.hotBoost > 1 ? recentRealVotes(rows.map((r) => r.b.id)) : new Map<string, number>(),
    economy.tasteGapBoost > 1 ? missingAxesFor(viewer).catch(() => [] as string[]) : ([] as string[]),
  ]);
  let openerId: string | null = null;
  const scored = rows.map((r) => {
    const boostActive = !!r.b.boostUntil && r.b.boostUntil > now && r.b.boostVotesLeft > 0;
    const pf = priorityFactor({ ppBalance: r.authorPP, openLoops: loops.get(r.b.authorId) ?? 0, boostActive, cap: economy.priorityCap });
    const base = feedScore(profile, {
      categoryId: r.b.categoryId,
      kidAgeTags: r.b.tags?.target?.kidAges ?? r.b.tags?.kidAge ?? [],
      authorCountry: r.authorCountry,
      // No friend/follow lift for anonymous battles: a boost from someone you follow would hint who posted it.
      isFriend: !isAnon(r.b.tags) && friends.has(r.b.authorId),
      isFollowed: !isAnon(r.b.tags) && followed.has(r.b.authorId),
      votes: r.b.votesA + r.b.votesB,
      hoursUntilDeadline: (r.b.deadline.getTime() - now.getTime()) / 3600_000,
      hoursSincePublish: (now.getTime() - r.b.createdAt.getTime()) / 3600_000,
      priorityFactor: pf,
    });
    const engaged = base * shuffleFactor(seed, r.b.id) * engagementFactor(r.b.engagementScore, eWeight);
    const d = decisions.get(r.b.id);
    // "What's on your mind this week?" (lib/mind.ts): battles on the topic they picked rise.
    const onMind = mindFactor(mind?.topic ?? null, { theme: r.b.tags?.brain?.theme, title: r.b.title, context: r.b.context }, economy.mindBoost, mind?.text);
    const brain = r.b.tags?.brain as { a?: string[]; b?: string[]; axes?: Record<string, string> } | undefined;
    const tests = battleAxes(brain?.a, brain?.b, brain?.axes);
    const fill = gapFactor(tests, missing, economy.tasteGapBoost);
    const score = engaged * skipFactor(d?.votes ?? 0, d?.skips ?? 0, avgPick, sWeight) * onMind * hotFactor(hot.get(r.b.id) ?? 0, economy.hotBoost) * fill
      * genericFactor(isGenericPhoto({ title: r.b.title, context: r.b.context, photos: Number(r.photos) || 0 }), economy.genericPhotoPenalty);
    const featured = !!r.b.tags?.featured;
    const human = isHumanBattle({ id: r.b.id, authorHasEmail: !!r.authorHasEmail, pickbot: r.b.tags?.pickbot, guest: !!r.authorIsGuest });
    const rates = rateOf(r.b.id);
    return { row: r, score, categoryId: r.b.categoryId, authorId: r.b.authorId, featured, human, fill: fill > 1, pf, openLoops: loops.get(r.b.authorId) ?? 0, firstRate: rates.deck, heroRate: rates.hero };
  });
  // Featured battles (battle.tags.featured) go first for everyone who hasn't voted on them yet.
  scored.sort((a, b) => b.score - a.score);
  // Holdout: the old order (featured → real people's → seeds). Engine (Shimon, Dec 2 2026): featured → first cards (new
  // visitors only) → real people's battles mixed with the battles most likely to get a vote (`realShare` real).
  const firstIds = new Set<string>();
  let picked: typeof scored;
  if (arm === "holdout") picked = tieredPick(scored, limit);
  else {
    const featuredList = scored.filter((x) => x.featured);
    const first = wantFirst
      ? pickFirst(scored.filter((x) => !x.featured), (x) => x.firstRate, (x) => x.row.b.id, seed, economy.firstCardsPool, economy.firstCardsShow)
      : [];
    for (const x of first) firstIds.add(x.row.b.id);
    const rest = scored.filter((x) => !x.featured && !firstIds.has(x.row.b.id));
    const real = diversify(rest.filter((x) => x.human), limit);
    const others = rest.filter((x) => !x.human);
    // The "gets votes" lane: for someone new, by first-timer vote rate; for everyone else, seeds that fill a missing
    // taste trait first, then by score (which already carries the vote-vs-skip signal).
    const likely = wantFirst
      ? diversify([...others].sort((a, b) => b.firstRate - a.firstRate), limit)
      : [...diversify(others.filter((x) => x.fill), limit), ...diversify(others.filter((x) => !x.fill), limit)].slice(0, limit);
    picked = [...featuredList, ...first].slice(0, limit);
    picked.push(...mixLanes(real, likely, economy.realShare, seed, limit - picked.length));
  }
  if (wantOpener) {
    const best = pickOpener(
      scored.filter((x) => !x.featured).map((x) => ({ x, ...(decisions.get(x.row.b.id) ?? { votes: 0, skips: 0 }) })),
      economy.openerMinDecisions,
      avgPick,
    );
    if (best) {
      const at = picked.indexOf(best.x);
      if (at !== -1) picked.splice(at, 1);
      else if (picked.length >= limit) picked.pop();
      picked.splice(picked.filter((p) => p.featured).length, 0, best.x);
      openerId = best.x.row.b.id;
    }
  }
  // Fresh battles test (Shimon, Dec 3 2026; lib/fresh.ts): a real person's battle in its first hour with few votes goes
  // right after the featured / first cards, for everyone. Battles in the 20% holdout never get it.
  const freshIds = new Set<string>();
  if (economy.freshOn > 0 && economy.freshBoostSlots > 0) {
    const boosted = freshBoostPick(
      scored.filter((x) => !x.featured && !firstIds.has(x.row.b.id) && x.row.b.id !== openerId).map((x) => ({
        x,
        id: x.row.b.id,
        human: x.human,
        on: isFreshOn(x.row.b.tags),
        createdAt: x.row.b.createdAt,
        votes: x.row.b.votesA + x.row.b.votesB,
      })),
      { now, hours: economy.freshBoostHours, maxVotes: economy.freshBoostVotes, slots: economy.freshBoostSlots },
    );
    for (const c of boosted) freshIds.add(c.id);
    const keep = picked.filter((p) => p.featured || firstIds.has(p.row.b.id) || p.row.b.id === openerId).length;
    picked = placeFresh(picked, boosted.map((c) => c.x), keep, limit);
  }
  const cards = await hydrateCards(picked.map((p) => p.row));
  const items = cards.map((c, i) => ({
    ...c,
    arm,
    topic: topicById.get(picked[i].row.b.id),
    score: picked[i].score,
    ...(picked[i].row.b.tags?.featured ? { featured: true } : {}),
    ...(picked[i].human ? { human: true } : {}),
    ...(openerId === picked[i].row.b.id ? { opener: true } : {}),
    ...(firstIds.has(picked[i].row.b.id) ? { firstPick: true } : {}),
    ...(freshIds.has(picked[i].row.b.id) ? { freshBoost: true } : {}),
    ...(wantFirstRates ? { firstRate: Math.round(picked[i].firstRate * 1000) / 1000, heroRate: Math.round(picked[i].heroRate * 1000) / 1000 } : {}),
    ...(wantRates ? { pickRate: Math.round(pickRate(decisions.get(picked[i].row.b.id)?.votes ?? 0, decisions.get(picked[i].row.b.id)?.skips ?? 0, avgPick) * 1000) / 1000 } : {}),
    ...(opts.debug ? { debug: { priorityFactor: picked[i].pf, openLoops: picked[i].openLoops } } : {}),
  })) as FeedItem[];
  return { items, counts };
}

/** Has this person (account, else device and an account it was linked to) voted on or skipped anything yet? */
async function hasDecided(viewer: { user: User | null; deviceId: string | null }) {
  const u = viewer.user?.id ?? null;
  const d = viewer.deviceId;
  if (!u && !d) return false;
  const who = (t: string) =>
    u
      ? sql`(${sql.raw(t)}.user_id = ${u}${d ? sql` OR ${sql.raw(t)}.device_id = ${d}` : sql``})`
      : sql`(${sql.raw(t)}.device_id = ${d} OR ${sql.raw(t)}.user_id = (SELECT dv.user_id FROM device dv WHERE dv.id = ${d}))`;
  const rows = await db.execute<{ yes: boolean }>(sql`
    SELECT (EXISTS (SELECT 1 FROM vote v WHERE ${who("v")}) OR EXISTS (SELECT 1 FROM skip s WHERE ${who("s")})) AS yes`);
  return !!rows[0]?.yes;
}

/** Per battle: real (non-seed) votes in the last 24 hours, for the hot boost. */
async function recentRealVotes(ids: string[]) {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const since = new Date(Date.now() - 86400_000).toISOString();
  const list = sql.join(ids.map((i) => sql`${i}`), sql`, `);
  const rows = await db.execute<{ id: string; n: number }>(sql`
    SELECT battle_id AS id, count(*)::int AS n FROM vote
    WHERE battle_id IN (${list}) AND created_at > ${since} AND NOT flagged AND COALESCE(source, '') <> 'seed'
    GROUP BY 1`);
  for (const r of rows) out.set(r.id, Number(r.n));
  return out;
}

/** Per battle: votes made in the Vote deck and skips (all time, real people only: seed votes have source 'seed'). */
async function deckDecisions(ids: string[]) {
  const out = new Map<string, { votes: number; skips: number }>();
  if (!ids.length) return out;
  const list = sql.join(ids.map((i) => sql`${i}`), sql`, `);
  const rows = await db.execute<{ id: string; votes: number; skips: number }>(sql`
    SELECT x.id,
      (SELECT count(*)::int FROM vote v WHERE v.battle_id = x.id AND v.source = 'feed' AND NOT v.flagged) AS votes,
      (SELECT count(*)::int FROM skip s WHERE s.battle_id = x.id) AS skips
    FROM (SELECT unnest(ARRAY[${list}]::text[]) AS id) x`);
  for (const r of rows) out.set(r.id, { votes: Number(r.votes), skips: Number(r.skips) });
  return out;
}
