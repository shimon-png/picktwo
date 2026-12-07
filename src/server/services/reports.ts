import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { battles, options, reports, users, votes } from "../db/schema";
import { getConfig } from "./config";
import { alertAdmins as pushAdmins } from "./admin-alerts";
import { isSevere, shouldAutoHide, SYSTEM_REASONS, REASON_LABELS, type ReportReason } from "./safety";
import { sendEmail } from "../email";
import { appUrl } from "@/lib/utils";
import { AppError } from "../errors";
import { accountKind } from "@/lib/report-view";

type ReportInput = { targetType: "BATTLE" | "REASON" | "USER"; targetId: string; reason: ReportReason; details?: string };

/**
 * A user (or guest) flags a battle, a reason or a profile. Signed-in users can flag a target once.
 * Battles hide themselves pending review once open flags reach the thresholds in `shouldAutoHide`.
 */
export async function submitReport(input: ReportInput, reporterId: string | null): Promise<{ hidden: boolean }> {
  if (reporterId) {
    const [dupe] = await db
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.targetId, input.targetId), eq(reports.reporterId, reporterId), eq(reports.status, "OPEN")));
    if (dupe) return { hidden: false };
  }
  await db.insert(reports).values({ ...input, details: input.details || null, reporterId });
  // Push every new report to the admins; child-safety reports also email (Alex, Nov 30 2026).
  await pushAdmins({
    kind: "report",
    title: input.reason === "minor_safety" ? "URGENT: child-safety report" : "New report",
    body: `${input.targetType.toLowerCase()} flagged: ${REASON_LABELS[input.reason] ?? input.reason}`,
    path: "/admin/reports",
    email: input.reason === "minor_safety",
  });
  let hidden = false;
  if (input.targetType === "BATTLE") {
    const [b] = await db
      .update(battles)
      .set({ reportCount: sql`${battles.reportCount} + 1` })
      .where(eq(battles.id, input.targetId))
      .returning({ id: battles.id, status: battles.status, slug: battles.slug, title: battles.title });
    if (!b) throw new AppError("NOT_FOUND", "That battle no longer exists");
    if (b.status !== "HIDDEN" && b.status !== "DELETED") {
      const { features } = await getConfig();
      const rows = await db
        .select({ reason: reports.reason, n: sql<number>`count(*)::int` })
        .from(reports)
        .where(and(eq(reports.targetId, b.id), eq(reports.status, "OPEN")))
        .groupBy(reports.reason);
      const counts = { total: 0, severe: 0, childSafety: 0 };
      for (const r of rows) {
        counts.total += r.n;
        if (isSevere(r.reason)) counts.severe += r.n;
        if (r.reason === "minor_safety") counts.childSafety += r.n;
      }
      if (shouldAutoHide(counts, features)) {
        await db.update(battles).set({ status: "HIDDEN", updatedAt: new Date() }).where(eq(battles.id, b.id));
        hidden = true;
        await alertAdmins(`Battle auto-hidden after ${counts.total} flag${counts.total > 1 ? "s" : ""}`, `"${b.title}" (${appUrl(`/b/${b.slug}`)})`);
      }
    }
  }
  if (input.targetType === "REASON" && input.reason === "minor_safety")
    await db.update(votes).set({ reasonHidden: true }).where(eq(votes.id, input.targetId));
  return { hidden };
}

/** A battle's photos were held by automated screening: record a system report so it lands in the admin queue. */
export async function recordAutoHold(battleId: string, title: string, slug: string, reasons: string[]) {
  await db.insert(reports).values({ targetType: "BATTLE", targetId: battleId, reason: SYSTEM_REASONS.autoScreen, details: reasons.join(", ").slice(0, 500) });
  await alertAdmins("Photo held for review", `"${title}" (${appUrl(`/b/${slug}`)}): ${reasons.join(", ")}`);
}

/**
 * Known-CSAM hash match on upload. The user is banned, the image URL is recorded (not deleted:
 * US law requires reporting to NCMEC's CyberTipline and preserving the material), and admins are alerted.
 */
export async function recordHashMatch(userId: string, imageUrls: string[]) {
  await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, userId));
  await db.insert(reports).values({
    targetType: "USER",
    targetId: userId,
    reason: SYSTEM_REASONS.hashMatch,
    details: `Matched image(s): ${imageUrls.join(" ")}`.slice(0, 500),
  });
  await alertAdmins("URGENT: known child abuse image blocked", `An upload matched a known CSAM hash. The account was banned. Report it to NCMEC (report.cybertip.org) within 24h and preserve the evidence. Details in ${appUrl("/admin/reports")}.`);
}

export const ADMIN_ACTIONS = ["approve", "hide", "delete", "ban", "dismiss"] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

/** Admin decision on a report. Applies to the target and closes every open report on it. */
export async function resolveReport(id: string, action: AdminAction, adminId: string) {
  const [r] = await db.select().from(reports).where(eq(reports.id, id));
  if (!r) throw new AppError("NOT_FOUND", "Report not found");
  if (r.targetType === "BATTLE") {
    const set = (status: "OPEN" | "HIDDEN" | "DELETED") => db.update(battles).set({ status, updatedAt: new Date() }).where(eq(battles.id, r.targetId));
    if (action === "hide") await set("HIDDEN");
    if (action === "delete") await set("DELETED");
    // Approve/dismiss un-hide; a battle past its deadline closes lazily on the next read.
    if (action === "approve" || action === "dismiss") await db.update(battles).set({ status: "OPEN", updatedAt: new Date() }).where(and(eq(battles.id, r.targetId), eq(battles.status, "HIDDEN")));
    if (action === "ban") {
      const [b] = await db.select({ a: battles.authorId }).from(battles).where(eq(battles.id, r.targetId));
      if (b) await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, b.a));
      await set("HIDDEN");
    }
  }
  if (r.targetType === "REASON") {
    if (action === "hide" || action === "delete") await db.update(votes).set({ reasonHidden: true }).where(eq(votes.id, r.targetId));
    if (action === "approve" || action === "dismiss") await db.update(votes).set({ reasonHidden: false }).where(eq(votes.id, r.targetId));
    if (action === "ban") {
      const [v] = await db.select({ u: votes.userId }).from(votes).where(eq(votes.id, r.targetId));
      if (v?.u) await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, v.u));
      await db.update(votes).set({ reasonHidden: true }).where(eq(votes.id, r.targetId));
    }
  }
  if (r.targetType === "USER" && action === "ban") await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, r.targetId));
  const status = action === "approve" || action === "dismiss" ? "DISMISSED" : "ACTIONED";
  await db
    .update(reports)
    .set({ status, resolvedBy: adminId, resolvedAt: new Date() })
    .where(and(eq(reports.targetId, r.targetId), eq(reports.status, "OPEN")));
}

export async function openReportCount() {
  const [{ n }] = await db.select({ n: sql<number>`count(DISTINCT ${reports.targetId})::int` }).from(reports).where(eq(reports.status, "OPEN"));
  return n;
}

/**
 * The admin review queue: one row per flagged target (open reports grouped), most urgent first
 * (hash matches, child safety, nudity, auto-screen holds, then the rest). Each row carries what was
 * reported so admins can decide without leaving the page (Alex, Dec 6 2026): a battle's question,
 * story and both options (photos blurred in the UI), a reason's text and the battle it's on, a
 * profile's name, bio, account kind and recent battles, plus every report with its reporter and note.
 */
export async function reviewQueue(limit = 100) {
  const rows = await db.execute<{
    target_type: "BATTLE" | "REASON" | "USER";
    target_id: string;
    report_id: string;
    reasons: string[];
    n: number;
    first_at: string;
    battle_slug: string | null;
    battle_title: string | null;
    battle_context: string | null;
    battle_status: string | null;
    battle_anon: boolean | null;
    author_handle: string | null;
    reason_text: string | null;
    reason_battle_slug: string | null;
    reason_battle_title: string | null;
    voter_handle: string | null;
    user_handle: string | null;
    user_name: string | null;
    user_bio: string | null;
    user_image: string | null;
    user_has_email: boolean | null;
    user_guest: boolean | null;
    user_banned: boolean | null;
    user_battles: number | null;
  }>(sql`
    SELECT r.target_type, r.target_id, (array_agg(r.id ORDER BY r.created_at))[1] AS report_id,
      array_agg(DISTINCT r.reason) AS reasons,
      count(*)::int AS n, to_char(min(r.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS first_at,
      b.slug AS battle_slug, b.title AS battle_title, b.context AS battle_context, b.status AS battle_status,
      coalesce((b.tags->>'anon')::boolean, false) AS battle_anon, au.handle AS author_handle,
      v.reason AS reason_text, vb.slug AS reason_battle_slug, vb.title AS reason_battle_title, vu.handle AS voter_handle,
      u.handle AS user_handle, u.name AS user_name, u.bio AS user_bio, u.image AS user_image,
      (u.email IS NOT NULL) AS user_has_email, (u.guest_device_id IS NOT NULL) AS user_guest, (u.banned_at IS NOT NULL) AS user_banned,
      (SELECT count(*)::int FROM battle ub WHERE ub.author_id = u.id AND ub.status <> 'DELETED') AS user_battles
    FROM report r
    LEFT JOIN battle b ON r.target_type = 'BATTLE' AND b.id = r.target_id
    LEFT JOIN "user" au ON au.id = b.author_id
    LEFT JOIN vote v ON r.target_type = 'REASON' AND v.id = r.target_id
    LEFT JOIN battle vb ON vb.id = v.battle_id
    LEFT JOIN "user" vu ON vu.id = v.user_id
    LEFT JOIN "user" u ON r.target_type = 'USER' AND u.id = r.target_id
    WHERE r.status = 'OPEN'
    GROUP BY r.target_type, r.target_id, b.slug, b.title, b.context, b.status, b.tags, au.handle, v.reason, vb.slug, vb.title, vu.handle,
      u.id, u.handle, u.name, u.bio, u.image, u.email, u.guest_device_id, u.banned_at
    ORDER BY max(CASE r.reason WHEN 'csam_hash_match' THEN 5 WHEN 'minor_safety' THEN 4 WHEN 'nudity' THEN 3 WHEN 'auto_screen' THEN 2 ELSE 0 END) DESC,
      count(*) DESC, min(r.created_at)
    LIMIT ${limit}`);
  const targetIds = rows.map((r) => r.target_id);
  const userIds = rows.filter((r) => r.target_type === "USER").map((r) => r.target_id);
  const [reportRows, userBattles] = await Promise.all([
    targetIds.length
      ? db.execute<{ target_id: string; reason: string; details: string | null; reporter: string | null; at: string }>(sql`
          SELECT r.target_id, r.reason, r.details, ru.handle AS reporter,
            to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at
          FROM report r LEFT JOIN "user" ru ON ru.id = r.reporter_id
          WHERE r.status = 'OPEN' AND r.target_id IN (${sql.join(targetIds.map((t) => sql`${t}`), sql`, `)})
          ORDER BY r.created_at`)
      : Promise.resolve([]),
    userIds.length
      ? db.execute<{ author_id: string; id: string; slug: string; title: string; status: string; anon: boolean }>(sql`
          SELECT * FROM (
            SELECT b.author_id, b.id, b.slug, b.title, b.status, coalesce((b.tags->>'anon')::boolean, false) AS anon,
              row_number() OVER (PARTITION BY b.author_id ORDER BY b.created_at DESC) AS rn
            FROM battle b WHERE b.status <> 'DELETED' AND b.author_id IN (${sql.join(userIds.map((t) => sql`${t}`), sql`, `)})
          ) x WHERE rn <= 3`)
      : Promise.resolve([]),
  ]);
  const battleIds = [...rows.filter((r) => r.target_type === "BATTLE").map((r) => r.target_id), ...userBattles.map((b) => b.id)];
  const opts = battleIds.length
    ? await db
        .select({ battleId: options.battleId, side: options.side, label: options.label, description: options.description, imageUrl: options.imageUrl, urlImage: options.urlImage })
        .from(options)
        .where(inArray(options.battleId, battleIds))
    : [];
  const optionsOf = (battleId: string) =>
    opts
      .filter((o) => o.battleId === battleId)
      .sort((a, b) => a.side.localeCompare(b.side))
      .map((o) => ({ side: o.side, label: o.label, description: o.description, url: o.imageUrl || o.urlImage }));
  return rows.map((r) => ({
    ...r,
    labels: r.reasons.map((x) => REASON_LABELS[x] ?? x),
    photos: r.target_type === "BATTLE" ? optionsOf(r.target_id) : [],
    reports: reportRows
      .filter((x) => x.target_id === r.target_id)
      .map((x) => ({ reason: REASON_LABELS[x.reason] ?? x.reason, details: x.details, reporter: x.reporter, at: x.at, system: (Object.values(SYSTEM_REASONS) as string[]).includes(x.reason) })),
    account: r.target_type === "USER" ? accountKind(r.target_id, r.user_has_email, r.user_guest) : null,
    recent: userBattles
      .filter((b) => b.author_id === r.target_id)
      .map((b) => ({ slug: b.slug, title: b.title, status: b.status, anon: b.anon, options: optionsOf(b.id).map((o) => o.label) })),
  }));
}

/** Email admins (MODERATION_ALERT_EMAIL, else CONTACT_ALERT_EMAIL) once Resend is configured. */
async function alertAdmins(subject: string, body: string) {
  const to = (process.env.MODERATION_ALERT_EMAIL || process.env.CONTACT_ALERT_EMAIL)?.trim();
  if (!to || !process.env.AUTH_RESEND_KEY) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const link = appUrl("/admin/reports");
  try {
    await sendEmail({
      to,
      subject: `[crowdpick moderation] ${subject}`,
      text: `${body}\n\nReview queue: ${link}`,
      html: `<p>${esc(body)}</p><p><a href="${link}">Open the review queue</a></p>`,
    });
  } catch (e) {
    console.error("[moderation] alert failed", e);
  }
}
