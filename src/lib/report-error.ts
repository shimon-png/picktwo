"use client";
/**
 * Browser side of the Health tab (Alex, Nov 30 2026): crashes, unhandled promise errors, red error toasts and
 * failed / slow requests go to POST /api/errors. Same problem once per 30s, at most 15 per page load. Never throws.
 * Never send text people typed: messages are app strings or JS error text.
 */
import { isDroppedStream, isFlowCode, isNotOurBug } from "@/lib/error-rules";

type Kind = "crash" | "promise" | "toast" | "fetch";
const recent = new Map<string, number>();
let sent = 0;
const MAX_PER_LOAD = 15;

export function reportError(kind: Kind, message: string, extra: { code?: string; status?: number; meta?: Record<string, unknown> } = {}) {
  try {
    if (typeof window === "undefined") return;
    if (isFlowCode(extra.code)) return;
    // A cut-off page stream is a network blip wherever it surfaces (error page, window error, promise; Dec 6 2026).
    if (kind !== "fetch" && kind !== "toast" && isDroppedStream(message)) return reportError("fetch", "Network error: page load", { code: "NETWORK" });
    // Wallet / in-app browser / extension scripts and the swear filter: not our bug (Alex, Dec 1 2026).
    if (isNotOurBug(message, typeof extra.meta?.stack === "string" ? extra.meta.stack : null)) return;
    const key = `${kind}|${extra.code ?? ""}|${message}`;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 30_000) return;
    recent.set(key, now);
    if (++sent > MAX_PER_LOAD) return;
    const body = JSON.stringify({ kind, message: String(message).slice(0, 1000), code: extra.code == null ? undefined : String(extra.code), status: extra.status, path: location.pathname, meta: extra.meta });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/errors", blob)) return;
    fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {}
}
