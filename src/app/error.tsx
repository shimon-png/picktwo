"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/report-error";
import { isDroppedStream, NETWORK_MESSAGE } from "@/lib/error-rules";

const RELOAD_KEY = "cp:stream-reload";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const dropped = isDroppedStream(error?.message);
  useEffect(() => {
    if (dropped) {
      // The page's data stream was cut off (Dec 6 2026). A network blip, not a crash: record it like other dropped
      // requests and reload once so the person usually never notices. Guarded so it can't loop.
      reportError("fetch", "Network error: page load", { code: "NETWORK" });
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
        if (Date.now() - last > 30_000 && navigator.onLine !== false) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          location.reload();
        }
      } catch {}
      return;
    }
    reportError("crash", error?.message || "Page crashed", { meta: { digest: error?.digest, page: "error-boundary", stack: error?.stack?.split("\n").slice(0, 5).join("\n").slice(0, 800) } });
  }, [error, dropped]);
  return (
    <div className="card mx-auto mt-10 max-w-sm space-y-3 p-6 text-center">
      <div className="text-4xl">{dropped ? "📶" : "😵"}</div>
      <h1 className=" text-xl font-medium">{dropped ? NETWORK_MESSAGE : "Something went wrong"}</h1>
      <button className="btn-primary" onClick={() => (dropped ? location.reload() : reset())}>Try again</button>
    </div>
  );
}
