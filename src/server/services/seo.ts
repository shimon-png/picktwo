/**
 * SEO data (Shimon, Dec 1 2026): which battle pages search engines may index, and the sitemap list.
 * Pure rules live in lib/seo.ts; this file only counts real votes.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { getEconomy } from "./config";
import { isIndexable, battlePath } from "@/lib/seo";
import type { Battle } from "../db/schema";

/** Votes on a battle that aren't seed votes. */
export async function realVoteCount(battleId: string): Promise<number> {
  const rows = await db.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM vote WHERE battle_id = ${battleId} AND source IS DISTINCT FROM 'seed'`,
  );
  return Number([...rows][0]?.n ?? 0);
}

/** Should this battle page be indexed? (public, closed, enough real votes, poster not banned) */
export async function battleIndexable(b: Battle): Promise<boolean> {
  const economy = await getEconomy();
  const base = { visibility: b.visibility, status: b.status, askingPreset: !!b.tags?.askingPreset };
  // Cheap checks first; only count votes when the rest already passes.
  if (!isIndexable({ ...base, realVotes: Number.MAX_SAFE_INTEGER }, economy.seoIndexMinVotes)) return false;
  const banned = await db.execute<{ banned: boolean }>(sql`SELECT banned_at IS NOT NULL AS banned FROM "user" WHERE id = ${b.authorId}`);
  if ([...banned][0]?.banned) return false;
  return isIndexable({ ...base, realVotes: await realVoteCount(b.id) }, economy.seoIndexMinVotes);
}

/** Every indexable battle for /sitemap.xml, newest change first (Google reads up to 50,000 per file). */
export async function sitemapBattles(limit = 45000): Promise<{ path: string; lastModified: string }[]> {
  const economy = await getEconomy();
  const min = Math.max(1, economy.seoIndexMinVotes);
  const rows = await db.execute<{ slug: string; title: string; changed: string }>(sql`
    SELECT b.slug, b.title,
      greatest(coalesce(b.closed_at, b.created_at), coalesce(o.reported_at, b.created_at))::text AS changed
    FROM battle b
    JOIN "user" u ON u.id = b.author_id
    LEFT JOIN outcome o ON o.battle_id = b.id
    WHERE b.visibility = 'PUBLIC' AND b.status = 'CLOSED' AND u.banned_at IS NULL
      AND (b.tags->>'askingPreset') IS NULL
      AND (SELECT count(*) FROM vote v WHERE v.battle_id = b.id AND v.source IS DISTINCT FROM 'seed') >= ${min}
    ORDER BY changed DESC
    LIMIT ${limit}`);
  return [...rows].map((r) => ({ path: battlePath(r.slug, r.title), lastModified: new Date(r.changed).toISOString() }));
}
