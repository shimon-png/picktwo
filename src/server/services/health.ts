/**
 * /admin/health data (Alex, Nov 30 2026): errors captured by services/errors.ts, grouped into problems, by screen,
 * by release, and the alerts sent. Days are New York days. Admin-only reads + the problem status switch.
 */
import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { appErrors, errorIssues } from "../db/schema";
import { sendEmail } from "../email";
import { adminAlertEmail } from "./admin-alerts";
import { trendBadge, type IssueExplanation } from "@/lib/error-rules";
import { appUrl } from "@/lib/utils";

const NY_TODAY = sql`(date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')`;
const WHO = sql`coalesce(${appErrors.userId}, ${appErrors.deviceId}, ${appErrors.id})`;

export type HealthTile = { key: string; label: string; today: number; avg7: number; badge: "normal" | "rising" | "spiking"; unit?: "%"; href?: string; note?: string; badgeText?: string; wide?: boolean };

export async function healthTiles(): Promise<HealthTile[]> {
  const [r] = await db.execute<{
    err_t: number; err_7: number; ppl_t: number; ppl_7: number; toast_t: number; toast_7: number; crash_t: number; crash_7: number;
    vfail_t: number; vfail_7: number; votes_t: number; votes_7: number;
    fix_open: number; fix_now: number; fix_new: number; words_t: number; words_7: number;
  }>(sql`
    WITH e AS (SELECT * FROM app_error WHERE created_at >= ${NY_TODAY} - interval '7 days'),
         v AS (SELECT created_at FROM vote WHERE created_at >= ${NY_TODAY} - interval '7 days' AND coalesce(source, '') <> 'seed')
    SELECT
      (SELECT count(*) FROM e WHERE created_at >= ${NY_TODAY})::int AS err_t,
      (SELECT count(*) FROM e WHERE created_at < ${NY_TODAY})::int AS err_7,
      (SELECT count(DISTINCT coalesce(user_id, device_id, id)) FROM e WHERE created_at >= ${NY_TODAY})::int AS ppl_t,
      (SELECT count(DISTINCT (coalesce(user_id, device_id, id), date_trunc('day', created_at AT TIME ZONE 'America/New_York'))) FROM e WHERE created_at < ${NY_TODAY})::int AS ppl_7,
      (SELECT count(*) FROM e WHERE kind = 'toast' AND created_at >= ${NY_TODAY})::int AS toast_t,
      (SELECT count(*) FROM e WHERE kind = 'toast' AND created_at < ${NY_TODAY})::int AS toast_7,
      (SELECT count(*) FROM e WHERE kind IN ('crash', 'promise') AND created_at >= ${NY_TODAY})::int AS crash_t,
      (SELECT count(*) FROM e WHERE kind IN ('crash', 'promise') AND created_at < ${NY_TODAY})::int AS crash_7,
      (SELECT count(*) FROM e WHERE source = 'server' AND path LIKE '%/vote%' AND created_at >= ${NY_TODAY})::int AS vfail_t,
      (SELECT count(*) FROM e WHERE source = 'server' AND path LIKE '%/vote%' AND created_at < ${NY_TODAY})::int AS vfail_7,
      (SELECT count(*) FROM v WHERE created_at >= ${NY_TODAY})::int AS votes_t,
      (SELECT count(*) FROM v WHERE created_at < ${NY_TODAY})::int AS votes_7,
      (SELECT count(*) FROM error_issue WHERE status IN ('NEW', 'LOOKING') AND last_seen >= now() - interval '7 days'
         AND coalesce(explain->>'priority', '') <> 'not_a_bug')::int AS fix_open,
      (SELECT count(*) FROM error_issue WHERE status IN ('NEW', 'LOOKING') AND last_seen >= now() - interval '7 days'
         AND explain->>'priority' = 'now')::int AS fix_now,
      (SELECT count(*) FROM error_issue WHERE status = 'NEW' AND first_seen >= ${NY_TODAY}
         AND coalesce(explain->>'priority', '') <> 'not_a_bug')::int AS fix_new,
      (SELECT count(*) FROM analytics_event WHERE name = 'words_blocked' AND created_at >= ${NY_TODAY})::int AS words_t,
      (SELECT count(*) FROM analytics_event WHERE name = 'words_blocked' AND created_at >= ${NY_TODAY} - interval '7 days' AND created_at < ${NY_TODAY})::int AS words_7`);
  const t = (key: string, label: string, today: number, week: number, href?: string): HealthTile => {
    const avg7 = week / 7;
    return { key, label, today, avg7, badge: trendBadge(today, avg7), href };
  };
  const pct = (fail: number, ok: number) => (fail + ok ? Math.round((1000 * fail) / (fail + ok)) / 10 : 0);
  const vt = pct(r.vfail_t, r.votes_t);
  const v7 = pct(r.vfail_7, r.votes_7);
  // Goal: zero (Alex, Dec 1 2026). Open problems seen in the last 7 days that aren't "Not a bug".
  const fix: HealthTile = {
    key: "fix", label: "Errors to fix", today: r.fix_open, avg7: 0, wide: true, href: "/admin/health#errors",
    badge: r.fix_now ? "spiking" : r.fix_open ? "rising" : "normal",
    badgeText: r.fix_now ? `${r.fix_now} fix now` : r.fix_open ? "Open" : "None, great",
    note: `${r.fix_new} new today · goal is zero`,
  };
  const words = t("words", "Language blocked (swear filter)", r.words_t, r.words_7);
  words.badge = "normal";
  words.badgeText = "Not a bug";
  return [
    fix,
    t("errors", "Errors", r.err_t, r.err_7),
    t("people", "People who hit an error", r.ppl_t, r.ppl_7),
    t("toasts", "Error messages seen", r.toast_t, r.toast_7, "/admin/health?kind=toast"),
    t("crashes", "Screen crashes", r.crash_t, r.crash_7, "/admin/health?kind=crash"),
    words,
    { key: "votefail", label: "Votes that failed", today: vt, avg7: v7, unit: "%", badge: vt <= Math.max(0.5, v7 * 1.5) ? "normal" : vt >= Math.max(2, v7 * 3) ? "spiking" : "rising", href: "/admin/health?screen=vote" },
  ];
}

export type IssueRow = {
  fingerprint: string; title: string; source: string; kind: string; path: string | null; status: string;
  count: number; firstSeen: string; lastSeen: string; people24h: number; count24h: number; explain: IssueExplanation | null;
};

export async function listIssues(f: { kind?: string; screen?: string; status?: string } = {}): Promise<IssueRow[]> {
  const kinds = f.kind === "crash" ? ["crash", "promise"] : f.kind ? [f.kind] : null;
  const rows = await db.execute<IssueRow & { first_seen: string; last_seen: string; people_24h: number; count_24h: number }>(sql`
    SELECT i.fingerprint, i.title, i.source, i.kind, i.path, i.status, i.count, i.explain,
           i.first_seen, i.last_seen,
           coalesce(d.people, 0)::int AS people_24h, coalesce(d.n, 0)::int AS count_24h
    FROM error_issue i
    LEFT JOIN (
      SELECT fingerprint, count(*) AS n, count(DISTINCT coalesce(user_id, device_id, id)) AS people
      FROM app_error WHERE created_at >= now() - interval '24 hours' GROUP BY fingerprint
    ) d ON d.fingerprint = i.fingerprint
    WHERE 1 = 1
      ${kinds ? sql`AND i.kind IN (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})` : sql``}
      ${f.screen ? sql`AND i.path ILIKE ${"%" + f.screen + "%"}` : sql``}
      ${f.status ? sql`AND i.status = ${f.status}` : sql`AND i.status <> 'IGNORE'`}
    ORDER BY (i.status = 'FIXED'), coalesce(d.people, 0) DESC, i.last_seen DESC
    LIMIT 60`);
  return [...rows].map((r) => ({
    fingerprint: r.fingerprint, title: r.title, source: r.source, kind: r.kind, path: r.path, status: r.status, count: r.count,
    firstSeen: new Date(r.first_seen).toISOString(), lastSeen: new Date(r.last_seen).toISOString(), people24h: r.people_24h, count24h: r.count_24h,
    explain: (r.explain as IssueExplanation | null) ?? null,
  }));
}

export type Occurrence = { at: string; who: string | null; guest: boolean; code: string | null; status: number | null; release: string | null; page: string | null; field: string | null; device: string | null; stack: string | null };

export async function issueDetail(fp: string) {
  const [issue] = await db.select().from(errorIssues).where(eq(errorIssues.fingerprint, fp)).limit(1);
  if (!issue) return null;
  const rows = await db.select().from(appErrors).where(eq(appErrors.fingerprint, fp)).orderBy(desc(appErrors.createdAt)).limit(40);
  const occ: Occurrence[] = rows.map((r) => {
    const m = r.meta as Record<string, unknown>;
    const ua = typeof m.ua === "string" ? m.ua : null;
    return {
      at: r.createdAt.toISOString(),
      who: r.userId ?? r.deviceId,
      guest: !r.userId,
      code: r.code,
      status: r.status,
      release: r.release,
      page: typeof m.page === "string" ? m.page : r.source === "client" ? r.path : null,
      field: typeof m.field === "string" && m.field ? m.field : null,
      device: ua ? shortDevice(ua) : null,
      stack: typeof m.stack === "string" ? m.stack : null,
    };
  });
  return { issue, occ };
}

/** "iPhone · Safari", "Android · Chrome", "Mac · Chrome"… from a user agent. */
export function shortDevice(ua: string): string {
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Other";
  const app = /Instagram/.test(ua) ? "Instagram app" : /FBAN|FBAV/.test(ua) ? "Facebook app" : /Twitter/.test(ua) ? "X app" : /CriOS|Chrome/.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "Browser";
  return `${os} · ${app}`;
}

export type ScreenRow = { screen: string; errors: number; people: number; toasts: number; crashes: number };

/** Last 7 days by the screen people were on (client path, or the page that made the API call). */
export async function byScreen(): Promise<ScreenRow[]> {
  const rows = await db.execute<ScreenRow>(sql`
    SELECT coalesce(nullif(CASE WHEN source = 'server' THEN meta->>'page' ELSE path END, ''), '(unknown)') AS screen,
           count(*)::int AS errors,
           count(DISTINCT ${WHO})::int AS people,
           count(*) FILTER (WHERE kind = 'toast')::int AS toasts,
           count(*) FILTER (WHERE kind IN ('crash', 'promise'))::int AS crashes
    FROM app_error WHERE created_at >= now() - interval '7 days'
    GROUP BY 1 ORDER BY people DESC, errors DESC LIMIT 20`);
  return [...rows];
}

export type ReleaseRow = { release: string; first: string; errors: number; people: number; newProblems: number };

/** Errors per deploy (git commit), newest first, so a bad release stands out. */
export async function byRelease(): Promise<ReleaseRow[]> {
  const rows = await db.execute<{ release: string; first: string; errors: number; people: number; new_problems: number }>(sql`
    WITH r AS (
      SELECT release, min(created_at) AS first, count(*) AS errors, count(DISTINCT ${WHO}) AS people
      FROM app_error WHERE release IS NOT NULL AND created_at >= now() - interval '14 days' GROUP BY release
    )
    SELECT r.release, r.first, r.errors::int, r.people::int,
      (SELECT count(*) FROM error_issue i WHERE i.first_seen >= r.first
         AND EXISTS (SELECT 1 FROM app_error a WHERE a.fingerprint = i.fingerprint AND a.release = r.release))::int AS new_problems
    FROM r ORDER BY r.first DESC LIMIT 8`);
  return [...rows].map((r) => ({ release: r.release, first: new Date(r.first).toISOString(), errors: r.errors, people: r.people, newProblems: r.new_problems }));
}

export type AlertRow = { at: string; kind: string; title: string; pushed: number; emailed: boolean };

export async function recentAlerts(): Promise<AlertRow[]> {
  const rows = await db.execute<{ at: string; props: { kind?: string; title?: string; pushed?: number; emailed?: boolean } }>(sql`
    SELECT created_at AS at, props FROM analytics_event WHERE name = 'admin_alert' ORDER BY created_at DESC LIMIT 25`);
  return [...rows].map((r) => ({ at: new Date(r.at).toISOString(), kind: r.props.kind ?? "", title: r.props.title ?? "", pushed: Number(r.props.pushed ?? 0), emailed: !!r.props.emailed }));
}

export const ISSUE_STATUSES = ["NEW", "LOOKING", "FIXED", "IGNORE"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export async function setIssueStatus(fp: string, status: IssueStatus) {
  await db
    .update(errorIssues)
    .set({ status, fixedAt: status === "FIXED" ? new Date() : null })
    .where(eq(errorIssues.fingerprint, fp));
}

/**
 * Daily email to the admins (Alex, Nov 30 2026: comments come in daily): top problems of the last 24h and the
 * typed reasons ("comments") real people left. Skipped when there's nothing to say or no alert email is set.
 */
export async function sendHealthDigest(): Promise<{ sent: boolean; problems: number; comments: number }> {
  const to = adminAlertEmail();
  const issues = (await listIssues()).filter((i) => i.count24h > 0).slice(0, 8);
  const comments = await db.execute<{ reason: string; title: string; slug: string }>(sql`
    SELECT v.reason, b.title, b.slug FROM vote v JOIN battle b ON b.id = v.battle_id
    WHERE v.reason IS NOT NULL AND v.reason <> '' AND coalesce(v.source, '') <> 'seed' AND NOT v.reason_hidden
      AND v.created_at >= now() - interval '24 hours'
    ORDER BY v.created_at DESC LIMIT 30`);
  const list = [...comments];
  if (!to || !process.env.AUTH_RESEND_KEY || (!issues.length && !list.length)) return { sent: false, problems: issues.length, comments: list.length };
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const health = appUrl("/admin/health");
  const text = [
    `Problems in the last 24h (${issues.length}):`,
    ...issues.map((i) => `- ${i.title} · ${i.path ?? ""} · ${i.people24h} people, ${i.count24h} times`),
    "",
    `New comments (${list.length}):`,
    ...list.map((c) => `- "${c.reason}" on "${c.title}" ${appUrl(`/b/${c.slug}`)}`),
    "",
    health,
  ].join("\n");
  const html = `<h3>Problems in the last 24h (${issues.length})</h3><ul>${issues.map((i) => `<li>${esc(i.title)} <small>${esc(i.path ?? "")} · ${i.people24h} people, ${i.count24h} times</small></li>`).join("")}</ul>
<h3>New comments (${list.length})</h3><ul>${list.map((c) => `<li>&ldquo;${esc(c.reason)}&rdquo; on <a href="${appUrl(`/b/${c.slug}`)}">${esc(c.title)}</a></li>`).join("")}</ul>
<p><a href="${health}">Open the Health tab</a> · <a href="${appUrl("/admin/comments")}">All comments</a></p>`;
  const r = await sendEmail({ to, subject: `[crowdpick] Daily health: ${issues.length} problems, ${list.length} comments`, text, html }).catch(() => ({ ok: false }));
  return { sent: r.ok, problems: issues.length, comments: list.length };
}
