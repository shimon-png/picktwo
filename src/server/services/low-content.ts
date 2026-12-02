/**
 * Low content moderation (Shimon, Dec 1 2026): /admin/low-content lists every new battle, newest first, and an admin
 * can pause one that doesn't give voters enough to decide. A paused battle (status PAUSED) leaves the Vote deck and
 * results, its page says "Paused due to not enough content", and the poster hears about it: by email when we have
 * one (and "My battles" emails are on), otherwise a notice in their browser on their next visit (`pausedNotices`).
 * The poster relaunches by posting it again with more details (BattleClient → composer prefilled).
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { battles, users, type User } from "../db/schema";
import { AppError } from "../errors";
import { track } from "../analytics";
import { deliver } from "./mailer";
import { notify } from "./notifications";
import { isAbusive } from "../moderation";

export const LOW_CONTENT_PAGE = 50;

export type LowContentRow = {
  id: string;
  slug: string;
  title: string;
  context: string | null;
  a: string;
  b: string;
  photos: number;
  votes: number;
  status: string;
  createdAt: string;
  poster: string | null;
  hasEmail: boolean;
  seed: boolean;
  /** The word filter flags its text (slurs, swearing, disguised spellings). */
  flagged: boolean;
};

/** New battles, newest first. `seeds` = include auto-seeded / seed content (off by default: real posts only). */
export async function lowContentList(opts: { page: number; seeds: boolean }): Promise<{ rows: LowContentRow[]; more: boolean }> {
  const page = Math.max(1, Math.min(100, Math.floor(opts.page) || 1));
  const seedCond = opts.seeds ? sql`true` : sql`b.id NOT LIKE 'seed\\_%' AND (b.tags->>'askingPreset') IS NULL`;
  const rows = await db.execute<{
    id: string;
    slug: string;
    title: string;
    context: string | null;
    a: string;
    b: string;
    photos: number;
    votes: number;
    status: string;
    created_at: string;
    handle: string | null;
    has_email: boolean;
    seed: boolean;
  }>(sql`
    SELECT b.id, b.slug, b.title, b.context, oa.label AS a, ob.label AS b,
      ((oa.image_url IS NOT NULL)::int + (ob.image_url IS NOT NULL)::int) AS photos,
      (b.votes_a + b.votes_b) AS votes, b.status, b.created_at::text AS created_at,
      u.handle, (u.email IS NOT NULL) AS has_email, (b.id LIKE 'seed\\_%') AS seed
    FROM battle b
    JOIN "user" u ON u.id = b.author_id
    JOIN "option" oa ON oa.battle_id = b.id AND oa.side = 'A'
    JOIN "option" ob ON ob.battle_id = b.id AND ob.side = 'B'
    WHERE b.status <> 'DELETED' AND ${seedCond}
    ORDER BY b.created_at DESC
    LIMIT ${LOW_CONTENT_PAGE * page + 1}`);
  const all = [...rows].map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    context: r.context,
    a: r.a,
    b: r.b,
    photos: Number(r.photos),
    votes: Number(r.votes),
    status: r.status,
    createdAt: r.created_at,
    poster: r.handle,
    hasEmail: !!r.has_email,
    seed: !!r.seed,
    flagged: [r.title, r.context, r.a, r.b].some((t) => isAbusive(t)),
  }));
  return { rows: all.slice(0, LOW_CONTENT_PAGE * page), more: all.length > LOW_CONTENT_PAGE * page };
}

/** Pause an open battle and tell the poster. Returns how they were told. */
export async function pauseBattle(id: string, admin: User): Promise<{ status: "PAUSED"; told: "email" | "browser" }> {
  const [b] = await db
    .update(battles)
    .set({ status: "PAUSED", updatedAt: new Date() })
    .where(and(eq(battles.id, id), eq(battles.status, "OPEN")))
    .returning({ id: battles.id, slug: battles.slug, title: battles.title, authorId: battles.authorId });
  if (!b) throw new AppError("CONFLICT", "Only a live battle can be paused");
  const [poster] = await db.select().from(users).where(eq(users.id, b.authorId));
  let told: "email" | "browser" = "browser";
  if (poster?.email) {
    const r = await deliver(poster, "battle_paused", b.id, { title: b.title, slug: b.slug });
    if (r === "sent" || r === "queued") told = "email";
  }
  // Always in Activity; `emailed: false` also makes it pop up in their browser on the next visit.
  await notify(db, b.authorId, "BATTLE_PAUSED", { slug: b.slug, title: b.title, emailed: told === "email" });
  track("battle_paused", { battleId: b.id, told }, { userId: admin.id });
  return { status: "PAUSED", told };
}

/** Undo: back to live (deadline unchanged; it closes lazily if that passed). */
export async function unpauseBattle(id: string, admin: User) {
  const [b] = await db
    .update(battles)
    // wordsOk: an admin looked at it, so the hourly word-filter sweep (pauseFlaggedBattles) won't pause it again.
    .set({ status: "OPEN", updatedAt: new Date(), tags: sql`coalesce(${battles.tags}, '{}'::jsonb) || '{"wordsOk": true}'::jsonb` })
    .where(and(eq(battles.id, id), eq(battles.status, "PAUSED")))
    .returning({ id: battles.id });
  if (!b) throw new AppError("CONFLICT", "This battle isn't paused");
  track("battle_unpaused", { battleId: b.id }, { userId: admin.id });
  return { status: "OPEN" as const };
}

/**
 * Word filter sweep (Dec 2 2026, Alex): pauses every live or finished public battle whose question, story or answers
 * the word filter now flags, so slurs written in disguise before the filter learned them ("/\/igger") come down.
 * Runs hourly (cron) and is idempotent. The poster isn't told: the "not enough content" notice would be the wrong
 * reason, and a relaunch goes through the filter anyway. An admin's Unpause marks the battle `tags.wordsOk` so the
 * sweep leaves a false alarm alone after that. Logged as `battle_paused` with `reason: "words"`.
 */
export async function pauseFlaggedBattles(): Promise<{ checked: number; paused: string[] }> {
  const rows = await db.execute<{ id: string; title: string; context: string | null; a: string | null; b: string | null; da: string | null; db: string | null }>(sql`
    SELECT b.id, b.title, b.context, oa.label AS a, ob.label AS b, oa.description AS da, ob.description AS db
    FROM battle b
    LEFT JOIN "option" oa ON oa.battle_id = b.id AND oa.side = 'A'
    LEFT JOIN "option" ob ON ob.battle_id = b.id AND ob.side = 'B'
    WHERE b.status IN ('OPEN', 'CLOSED') AND (b.tags->>'wordsOk') IS NULL`);
  const all = [...rows];
  const ids = all.filter((r) => [r.title, r.context, r.a, r.b, r.da, r.db].some((t) => isAbusive(t))).map((r) => r.id);
  const paused: string[] = [];
  for (const id of ids) {
    const [b] = await db
      .update(battles)
      .set({ status: "PAUSED", updatedAt: new Date() })
      .where(and(eq(battles.id, id), sql`${battles.status} IN ('OPEN', 'CLOSED')`))
      .returning({ id: battles.id });
    if (!b) continue;
    paused.push(b.id);
    track("battle_paused", { battleId: b.id, told: "none", reason: "words" }, {});
  }
  return { checked: all.length, paused };
}

export type PausedNotice = { id: string; slug: string; title: string };

/**
 * Pause notices the person hasn't seen yet and wasn't emailed: for their account, or (signed out) for the hidden
 * guest account tied to this browser (post-to-keep-voting questions).
 */
export async function pausedNotices(v: { user: User | null; deviceId: string | null }): Promise<PausedNotice[]> {
  const who = v.user
    ? sql`n.user_id = ${v.user.id}`
    : v.deviceId
      ? sql`n.user_id IN (SELECT id FROM "user" WHERE guest_device_id = ${v.deviceId})`
      : null;
  if (!who) return [];
  const rows = await db.execute<{ id: string; slug: string; title: string }>(sql`
    SELECT n.id, n.payload->>'slug' AS slug, n.payload->>'title' AS title
    FROM notification n
    WHERE ${who} AND n.type = 'BATTLE_PAUSED' AND (n.payload->>'emailed') = 'false' AND (n.payload->>'noticeSeen') IS NULL
    ORDER BY n.created_at DESC LIMIT 5`);
  return [...rows].map((r) => ({ id: r.id, slug: r.slug, title: r.title }));
}

export async function markPausedNoticesSeen(v: { user: User | null; deviceId: string | null }, ids: string[]) {
  const mine = await pausedNotices(v);
  const ok = mine.map((n) => n.id).filter((id) => ids.includes(id));
  if (!ok.length) return { ok: true };
  await db.execute(sql`UPDATE notification SET payload = payload || '{"noticeSeen": true}'::jsonb
    WHERE id IN (${sql.join(ok.map((i) => sql`${i}`), sql`, `)})`);
  return { ok: true };
}
