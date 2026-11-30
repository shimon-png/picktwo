"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError("crash", error?.message || "Page crashed", { meta: { digest: error?.digest, page: "error-boundary", stack: error?.stack?.split("\n").slice(0, 5).join("\n").slice(0, 800) } });
  }, [error]);
  return (
    <div className="card mx-auto mt-10 max-w-sm space-y-3 p-6 text-center">
      <div className="text-4xl">😵</div>
      <h1 className=" text-xl font-medium">Something went wrong</h1>
      <button className="btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
