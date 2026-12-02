/**
 * Error capture for the Health tab (Alex, Nov 30 2026). `recordError()` saves one occurrence (`app_error`), keeps
 * the per-problem row (`error_issue`: count, last seen, status) and pings admins on a new problem, a Fixed problem
 * coming back, or a spike (pure rules in lib/error-rules.ts). Never throws: capture must never break a request.
 */
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "../db";
import { appErrors, errorIssues } from "../db/schema";
import { alertAdmins } from "./admin-alerts";
import { SPIKE_WINDOW_MIN, alertReason, alertTitle, cleanMessage, fingerprint, isNotOurBug, screenOf, type ErrorKind, type ErrorSource } from "@/lib/error-rules";
import { explainIssue } from "./error-explain";

export type ErrorInput = {
  source: ErrorSource;
  kind: ErrorKind;
  message: string;
  code?: string | null;
  status?: number | null;
  path?: string | null;
  userId?: string | null;
  deviceId?: string | null;
  meta?: Record<string, unknown>;
};

const KIND_LABEL: Record<ErrorKind, string> = { api: "Request refused", crash: "Screen crashed", promise: "Script error", toast: "Error shown", fetch: "Request failed" };

export async function recordError(e: ErrorInput): Promise<void> {
  try {
    // Third-party scripts (wallets, in-app browsers, extensions) and the swear filter are not our bugs.
    if (isNotOurBug(e.message, typeof e.meta?.stack === "string" ? e.meta.stack : null)) return;
    const message = cleanMessage(e.message);
    const path = screenOf(e.path);
    const fp = fingerprint({ source: e.source, kind: e.kind, code: e.code, message, path });
    const now = new Date();
    await db.insert(appErrors).values({
      source: e.source,
      kind: e.kind,
      code: e.code?.slice(0, 40) ?? null,
      status: e.status ?? null,
      message,
      path,
      fingerprint: fp,
      userId: e.userId ?? null,
      deviceId: e.deviceId ?? null,
      release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      meta: e.meta ?? {},
    });
    const [prev] = await db.select().from(errorIssues).where(eq(errorIssues.fingerprint, fp)).limit(1);
    const title = `${KIND_LABEL[e.kind]}: ${message}`.slice(0, 300);
    if (!prev) {
      await db
        .insert(errorIssues)
        .values({ fingerprint: fp, title, source: e.source, kind: e.kind, path, count: 1, firstSeen: now, lastSeen: now })
        .onConflictDoUpdate({ target: errorIssues.fingerprint, set: { count: sql`${errorIssues.count} + 1`, lastSeen: now } });
    } else {
      await db
        .update(errorIssues)
        .set({
          count: sql`${errorIssues.count} + 1`,
          lastSeen: now,
          // A Fixed problem that shows up again reopens.
          ...(prev.status === "FIXED" ? { status: "NEW", fixedAt: null } : {}),
        })
        .where(eq(errorIssues.fingerprint, fp));
    }
    const since = new Date(now.getTime() - SPIKE_WINDOW_MIN * 60_000);
    const [{ people }] = await db
      .select({ people: sql<number>`count(DISTINCT coalesce(${appErrors.userId}, ${appErrors.deviceId}, ${appErrors.id}))::int` })
      .from(appErrors)
      .where(and(eq(appErrors.fingerprint, fp), gte(appErrors.createdAt, since)));
    // Error toasts mirror a server error (already alerted) or a flow answer, and dropped connections (NETWORK) are
    // usually the visitor's signal (Shimon, Dec 1 2026): these only alert on a spike (5+ people in 15 min).
    const spikeOnly = e.kind === "toast" || e.code === "NETWORK";
    // A spike-only problem marked Fixed that shows up once more (a phone still offline after the retry) isn't news either.
    const status = spikeOnly && prev?.status === "FIXED" ? "NEW" : (prev?.status ?? "NEW");
    const reason = alertReason({ isNew: !prev && !spikeOnly, status, lastAlertAt: prev?.lastAlertAt ?? null }, people, now);
    // A brand-new problem gets its AI explanation right away, so the alert and the Health tab say what to do.
    if (!prev) await explainIssue(fp).catch(() => null);
    if (!reason) return;
    await db.update(errorIssues).set({ lastAlertAt: now }).where(eq(errorIssues.fingerprint, fp));
    await alertAdmins({
      kind: "error",
      title: alertTitle(reason, people),
      body: `${title}${path ? ` · ${path}` : ""}`,
      path: `/admin/health?issue=${fp}`,
      tag: `err-${fp}`,
      email: true,
    });
  } catch (err) {
    console.error("[errors] capture failed", err);
  }
}
