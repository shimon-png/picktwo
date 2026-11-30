/**
 * Health tab rules (Alex, Nov 30 2026; plan doc "Crowd Pick: error alerts, health tab and heat maps"). Pure.
 * Which errors we keep, how they group into one problem (fingerprint) and when admins get pinged.
 */

export type ErrorSource = "server" | "client";
export type ErrorKind = "api" | "crash" | "promise" | "toast" | "fetch";

/**
 * Server API errors worth recording. 5xx always; validation (400) because a schema refusing a normal request is
 * how bugs look (e.g. "Number must be less than or equal to 3600000" on a vote). Expected flow answers
 * (sign up first, rate limited, voting closed, not found, post first…) are not errors.
 */
export function shouldRecordServer(status: number, code: string | null): boolean {
  if (status >= 500) return true;
  return code === "VALIDATION";
}

/** Messages people see as normal flow, even when shown as a red toast. */
const FLOW_CODES = new Set(["SIGNUP_REQUIRED", "RATE_LIMITED", "VOTING_CLOSED", "POST_REQUIRED", "LOOPS_OPEN", "LIMIT_REACHED", "UNAUTHORIZED", "NOT_FOUND", "INSUFFICIENT_POINTS"]);
export function isFlowCode(code: string | null | undefined): boolean {
  return !!code && FLOW_CODES.has(code);
}

/** Cut and clean a message: one line, ≤ 300 characters, ids/emails/long tokens masked so they group. */
export function cleanMessage(raw: unknown): string {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/\b(?=[A-Za-z0-9_-]{16,}\b)(?=[^\s]*\d)[A-Za-z0-9_-]+\b/g, "<id>")
    .slice(0, 300) || "(no message)";
}

/** Path without query, ids collapsed so /b/abc123 and /b/xyz789 are one screen. */
export function screenOf(path: string | null | undefined): string {
  if (!path) return "";
  let p = path.split(/[?#]/)[0] || "/";
  try {
    if (/^https?:\/\//.test(p)) p = new URL(p).pathname;
  } catch {}
  return p
    .split("/")
    .map((seg, i) => {
      if (i === 0 || !seg) return seg;
      const prev = p.split("/")[i - 1];
      if (["b", "u", "ask", "messages", "person", "list", "go", "e"].includes(prev) && seg !== "questions") return "[id]";
      return /\d/.test(seg) && seg.length >= 6 ? "[id]" : seg;
    })
    .join("/")
    .slice(0, 120);
}

/** One problem = same source, kind, code, cleaned message and screen. Short stable hash (FNV-1a, hex). */
export function fingerprint(e: { source: ErrorSource; kind: ErrorKind; code?: string | null; message: string; path?: string | null }): string {
  const key = [e.source, e.kind, e.code ?? "", cleanMessage(e.message), screenOf(e.path)].join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export const SPIKE_PEOPLE = 5;
export const SPIKE_WINDOW_MIN = 15;
export const ALERT_COOLDOWN_MIN = 60;

export type AlertReason = "new" | "reopened" | "spike" | null;

/**
 * Should this occurrence ping admins? New problem → yes. A problem marked Fixed that shows up again → yes
 * (it reopens). SPIKE_PEOPLE+ different people in SPIKE_WINDOW_MIN minutes → yes. Never more than once per
 * ALERT_COOLDOWN_MIN per problem (except the first). Ignored problems never alert.
 */
export function alertReason(issue: { isNew: boolean; status: string; lastAlertAt: Date | null }, peopleInWindow: number, now: Date): AlertReason {
  if (issue.isNew) return "new";
  if (issue.status === "IGNORE") return null;
  const cooled = !issue.lastAlertAt || now.getTime() - issue.lastAlertAt.getTime() >= ALERT_COOLDOWN_MIN * 60_000;
  if (issue.status === "FIXED") return "reopened";
  if (peopleInWindow >= SPIKE_PEOPLE && cooled) return "spike";
  return null;
}

export function alertTitle(reason: Exclude<AlertReason, null>, people: number): string {
  if (reason === "new") return "New error on crowdpick";
  if (reason === "reopened") return "A fixed error came back";
  return `Error spike: ${people} people in ${SPIKE_WINDOW_MIN} min`;
}

/** Badge for a tile: today vs the 7-day daily average. */
export function trendBadge(today: number, avg7: number): "normal" | "rising" | "spiking" {
  if (today <= Math.max(2, avg7 * 1.25)) return "normal";
  if (today >= Math.max(10, avg7 * 3)) return "spiking";
  return "rising";
}
