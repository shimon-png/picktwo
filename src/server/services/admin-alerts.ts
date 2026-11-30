/**
 * Alerts to the admins (Alex + Shimon; Alex, Nov 30 2026): web push to every admin's subscribed phones/browsers,
 * plus optional email to ADMIN_ALERT_EMAIL (else MODERATION_ALERT_EMAIL, else CONTACT_ALERT_EMAIL). Used for new or
 * spiking errors, new contact messages, new reports and DMs to an admin. Never throws.
 * Admins turn push on from the Health tab ("Alerts on this device"). Each alert logs `admin_alert`.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { sendPush } from "./push";
import { sendEmail } from "../email";
import { track } from "../analytics";
import { builtInAdminHashes } from "../viewer";
import { appUrl } from "@/lib/utils";

let cache: { at: number; ids: string[] } | null = null;

/** Every admin account id (ADMIN role, built-in admin emails, ADMIN_EMAILS). Cached 10 minutes. */
export async function adminUserIds(): Promise<string[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.ids;
  const hashes = builtInAdminHashes();
  const listed = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const rows = await db.execute<{ id: string }>(sql`
    SELECT id FROM "user"
    WHERE role = 'ADMIN'
       OR (email IS NOT NULL AND encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex') IN (${sql.join(hashes.map((h) => sql`${h}`), sql`, `)}))
       ${listed.length ? sql`OR lower(email) IN (${sql.join(listed.map((e) => sql`${e}`), sql`, `)})` : sql``}`);
  cache = { at: Date.now(), ids: [...rows].map((r) => r.id) };
  return cache.ids;
}

export function adminAlertEmail(): string | null {
  return (process.env.ADMIN_ALERT_EMAIL || process.env.MODERATION_ALERT_EMAIL || process.env.CONTACT_ALERT_EMAIL)?.trim() || null;
}

export type AdminAlert = { kind: "error" | "contact" | "report" | "dm"; title: string; body: string; path: string; tag?: string; email?: boolean };

export async function alertAdmins(a: AdminAlert): Promise<void> {
  try {
    const ids = await adminUserIds();
    let pushed = 0;
    for (const id of ids) pushed += await sendPush(id, { title: a.title, body: a.body.slice(0, 180), url: a.path, tag: a.tag ?? `admin-${a.kind}` });
    let emailed = false;
    const to = adminAlertEmail();
    if (a.email && to && process.env.AUTH_RESEND_KEY) {
      const link = appUrl(a.path);
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      const r = await sendEmail({
        to,
        subject: `[crowdpick] ${a.title}`,
        text: `${a.body}\n\n${link}`,
        html: `<p>${esc(a.body)}</p><p><a href="${link}">Open</a></p>`,
      }).catch(() => ({ ok: false }));
      emailed = r.ok;
    }
    track("admin_alert", { kind: a.kind, title: a.title.slice(0, 80), pushed, emailed }, {});
  } catch (e) {
    console.error("[admin-alert]", e);
  }
}
