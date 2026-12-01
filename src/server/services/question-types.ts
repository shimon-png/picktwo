/**
 * "What kind of questions do people ask?" on the Brain (Dec 1 2026): real people's battles (incl. guests' anonymous
 * posts and Pickbot crowd questions) by AI question type (`battle.tags.brain.qtype`, lib/brain-tags.ts), all time
 * from the clean start and the last 7 days, with average real votes each. Pure math in question-types-rules.ts.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { brainScope, type BrainView } from "./brain";
import { summarizeQtypes } from "./question-types-rules";

export async function questionTypeStats(view: BrainView) {
  const scope = await brainScope(view, 3650);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const rows = await db.execute<{ qtype: string | null; theme: string | null; recent: boolean; votes: number }>(sql`
    SELECT b.tags->'brain'->>'qtype' AS qtype, b.tags->'brain'->>'theme' AS theme,
      (b.created_at >= ${weekAgo}) AS recent,
      (SELECT count(*)::int FROM vote v WHERE v.battle_id = b.id AND ${scope.vt}) AS votes
    FROM battle b
    WHERE b.status <> 'DELETED' AND b.id NOT LIKE 'ask\\_%' AND b.id NOT LIKE 'seed\\_%'
      AND (${scope.bt} OR (COALESCE((b.tags->>'pickbot')::boolean, false) AND b.created_at >= ${scope.cleanFrom ?? "1970-01-01"}))`);
  return summarizeQtypes(rows.map((r) => ({ qtype: r.qtype, theme: r.theme, recent: !!r.recent, votes: Number(r.votes) })));
}
