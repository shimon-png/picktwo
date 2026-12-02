import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { getEconomy } from "./config";
import { inHoldout } from "./ranking";
import { nyStart } from "./gate-email-rules";
import { twoProportionP } from "./gate-test-rules";
import type { Seen } from "./first-cards-rules";

/**
 * First cards (Shimon, Dec 2 2026; rules in first-cards-rules.ts). Per battle, how new visitors (a guest browser in
 * its first 24 hours) did when they saw it: in the Vote deck as one of their first 3 cards (`card_shown`, vote source
 * `feed`), and in the homepage hero (`hero_shown`, vote source `home`). Real people only (Brain Clean rules), last 14
 * days. Cached per server instance for 10 minutes: it runs for every new visitor's deck and every homepage load.
 */
export type FirstStats = { deck: Map<string, Seen>; hero: Map<string, Seen> };

const TTL_MS = 10 * 60_000;
const DAYS = 14;
let cached: { at: number; data: FirstStats } | null = null;
let pending: Promise<FirstStats> | null = null;

export async function firstCardStats(): Promise<FirstStats> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.data;
  if (!pending) {
    pending = load()
      .then((data) => {
        cached = { at: Date.now(), data };
        return data;
      })
      // Never break the deck or the homepage over this: fall back to the last numbers (or none = general vote rate).
      .catch((e) => {
        console.error("[first-cards] stats failed", e);
        return cached?.data ?? { deck: new Map(), hero: new Map() };
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

async function load(): Promise<FirstStats> {
  const { since, ev } = await brainScope("clean", DAYS);
  const rows = await db.execute<{ surface: string; battle_id: string; seen: number; voted: number }>(sql`
    WITH s AS (
      SELECT DISTINCT CASE WHEN e.name = 'card_shown' THEN 'deck' ELSE 'hero' END AS surface,
        e.props->>'battleId' AS battle_id, e.device_id
      FROM analytics_event e JOIN device d ON d.id = e.device_id
      WHERE e.name IN ('card_shown', 'hero_shown') AND e.created_at > ${since} AND ${ev}
        AND e.user_id IS NULL AND e.props ? 'battleId'
        AND e.created_at < d.created_at + interval '1 day'
        AND (e.name = 'hero_shown' OR (e.props->>'pos' ~ '^[0-9]+$' AND (e.props->>'pos')::int <= 3))
    )
    SELECT s.surface, s.battle_id, count(*)::int AS seen,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM vote v WHERE v.battle_id = s.battle_id AND v.device_id = s.device_id AND NOT v.flagged
          AND v.source = CASE WHEN s.surface = 'deck' THEN 'feed' ELSE 'home' END))::int AS voted
    FROM s GROUP BY 1, 2`);
  const out: FirstStats = { deck: new Map(), hero: new Map() };
  for (const r of rows) (r.surface === "deck" ? out.deck : out.hero).set(r.battle_id, { seen: Number(r.seen), voted: Number(r.voted) });
  return out;
}

/**
 * Brain → Experiments "First cards": new guest browsers first seen since economy `firstCardsFrom`, the engine group
 * (first cards + mix) vs the engagement holdout (old order). Decided on the share who voted at least once.
 */
export async function firstCardsTest(view: BrainView = "clean") {
  const economy = await getEconomy();
  const start = nyStart(economy.firstCardsFrom);
  const { ev } = await brainScope(view, 3650);
  const on = economy.firstCardsOn > 0 && !!start && start.getTime() <= Date.now();
  if (!start) return { on: false, startedAt: null, holdoutPct: economy.engagementHoldoutPct, engine: zero(), holdout: zero(), p: null };
  const rows = await db.execute<{ id: string; votes: number; home: number }>(sql`
    SELECT d.id,
      (SELECT count(*)::int FROM vote v WHERE v.device_id = d.id AND NOT v.flagged AND COALESCE(v.source, '') <> 'seed') AS votes,
      (SELECT count(*)::int FROM vote v WHERE v.device_id = d.id AND NOT v.flagged AND v.source = 'home') AS home
    FROM device d
    WHERE d.created_at >= ${start.toISOString()}
      AND EXISTS (SELECT 1 FROM analytics_event e WHERE e.device_id = d.id AND e.name = 'session_start' AND e.user_id IS NULL AND ${ev})`);
  const engine = zero();
  const holdout = zero();
  for (const r of rows) {
    const g = inHoldout(r.id, economy.engagementHoldoutPct) ? holdout : engine;
    g.visitors++;
    g.votes += Number(r.votes);
    if (Number(r.votes) > 0) g.voted++;
    if (Number(r.home) > 0) g.votedHome++;
  }
  return {
    on,
    startedAt: start.toISOString(),
    holdoutPct: economy.engagementHoldoutPct,
    engine,
    holdout,
    p: twoProportionP(engine.voted, engine.visitors, holdout.voted, holdout.visitors),
  };
}

function zero() {
  return { visitors: 0, voted: 0, votedHome: 0, votes: 0 };
}

/** Brain → Deck: battles new visitors vote on most (the pool the first cards come from). */
export async function firstCardsTable() {
  const s = await firstCardStats();
  const ids = [...new Set([...s.deck.keys(), ...s.hero.keys()])];
  if (!ids.length) return [];
  const info = await db.execute<{ id: string; slug: string; title: string; status: string }>(
    sql`SELECT id, slug, title, status FROM battle WHERE id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`,
  );
  return info
    .map((b) => ({ ...b, deck: s.deck.get(b.id) ?? { seen: 0, voted: 0 }, hero: s.hero.get(b.id) ?? { seen: 0, voted: 0 } }))
    .filter((b) => b.deck.seen + b.hero.seen >= 3);
}
