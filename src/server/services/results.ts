/**
 * "All results" page (/results, Shimon, Dec 1 2026): every public battle on the site with its split, so people can
 * browse outcomes. The battle page itself still hides the split until you vote (no bias on the voting card).
 * Public + not hidden + poster not banned; "People like you are asking" preset battles stay out (they live in their card).
 * Posters aren't shown, so anonymous battles stay anonymous.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";

export const RESULTS_PAGE = 30;
export type ResultsSort = "top" | "new";

export type ResultRow = {
  slug: string;
  title: string;
  a: string;
  b: string;
  votesA: number;
  votesB: number;
  open: boolean;
  createdAt: string;
};

export async function listResults(opts: { sort: ResultsSort; page: number }): Promise<{ rows: ResultRow[]; more: boolean }> {
  const page = Math.max(1, Math.min(200, Math.floor(opts.page) || 1));
  const order = opts.sort === "new" ? sql`b.created_at DESC` : sql`(b.votes_a + b.votes_b) DESC, b.created_at DESC`;
  const rows = await db.execute<{
    slug: string;
    title: string;
    a: string;
    b: string;
    votes_a: number;
    votes_b: number;
    open: boolean;
    created_at: string;
  }>(sql`
    SELECT b.slug, b.title, oa.label AS a, ob.label AS b, b.votes_a, b.votes_b,
      (b.status = 'OPEN' AND b.deadline > now()) AS open, b.created_at::text AS created_at
    FROM battle b
    JOIN "user" u ON u.id = b.author_id
    JOIN "option" oa ON oa.battle_id = b.id AND oa.side = 'A'
    JOIN "option" ob ON ob.battle_id = b.id AND ob.side = 'B'
    WHERE b.visibility = 'PUBLIC' AND b.status IN ('OPEN', 'CLOSED') AND u.banned_at IS NULL
      AND (b.tags->>'askingPreset') IS NULL AND (b.votes_a + b.votes_b) > 0
    ORDER BY ${order}
    LIMIT ${RESULTS_PAGE * page + 1}`);
  const all = [...rows].map((r) => ({
    slug: r.slug,
    title: r.title,
    a: r.a,
    b: r.b,
    votesA: Number(r.votes_a),
    votesB: Number(r.votes_b),
    open: !!r.open,
    createdAt: r.created_at,
  }));
  return { rows: all.slice(0, RESULTS_PAGE * page), more: all.length > RESULTS_PAGE * page };
}
