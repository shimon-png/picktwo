"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/** Sends uncaught browser errors and unhandled promise rejections to the Health tab. Renders nothing. */
export function ErrorCapture() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Cross-origin scripts (ads, Clarity, X pixel) only say "Script error." with no detail: skip them.
      if (!e.message || e.message === "Script error." || (e.filename && !e.filename.startsWith(location.origin))) return;
      reportError("crash", e.message, { meta: { src: e.filename?.replace(location.origin, "").slice(0, 120), line: e.lineno, col: e.colno, stack: e.error?.stack?.split("\n").slice(0, 5).join("\n").slice(0, 800) } });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; code?: string; status?: number; stack?: string } | string | undefined;
      const message = typeof r === "string" ? r : r?.message || "Unhandled promise rejection";
      const code = typeof r === "object" ? r?.code : undefined;
      // ApiErrors were already captured on the server (5xx / validation) or are normal flow answers.
      if (typeof r === "object" && typeof r?.status === "number") return;
      reportError("promise", message, { code, meta: { stack: typeof r === "object" ? r?.stack?.split("\n").slice(0, 5).join("\n").slice(0, 800) : undefined } });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
