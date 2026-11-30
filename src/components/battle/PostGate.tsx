"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PenLine } from "lucide-react";
import { ApiError } from "@/lib/client";
import { logEvent } from "@/lib/events";

/**
 * "Post a question to keep voting" A/B test (services/post-gate.ts). Any vote surface calls `openPostGate()` when the
 * server says so (a vote response's `postGate`, or a refused vote: POST_REQUIRED); the one <PostGateWall /> in the
 * layout listens and covers the page with a wall that can't be closed, leading to the quick form at /post/quick.
 */
const EVENT = "cp:post-gate";

export function openPostGate(delayMs = 0) {
  setTimeout(() => window.dispatchEvent(new CustomEvent(EVENT)), delayMs);
}

/** True when a vote error means "post first"; opens the wall too. */
export function handlePostRequired(e: unknown): boolean {
  if (e instanceof ApiError && e.code === "POST_REQUIRED") {
    openPostGate();
    return true;
  }
  return false;
}

/** Opens the wall as soon as the page loads (the Vote page, for someone already past the limit). */
export function OpenPostGate() {
  useEffect(() => openPostGate(300), []);
  return null;
}

export function PostGateWall({ initialOpen = false }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const path = usePathname();
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (open) logEvent("post_gate_shown", { path });
  }, [open, path]);
  if (!open || path.startsWith("/post")) return null;
  const next = encodeURIComponent(path || "/vote");
  return (
    <div role="dialog" aria-modal="true" aria-label="Post a question to continue voting" className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" data-testid="post-gate">
      <div className="w-full max-w-md space-y-4 rounded-[24px] bg-white p-6 text-center shadow-lift">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-900 text-accent" aria-hidden>
          <PenLine className="size-7" />
        </span>
        <h2 className="text-[28px] leading-tight">Post a question to continue voting</h2>
        <p className="text-[15px] text-ink/70">Everyone here asks too. Post one quick question (it takes 20 seconds) and keep voting as much as you like.</p>
        <a href={`/post/quick?next=${next}`} className="btn-primary block w-full !py-3 text-[16px]" onClick={() => logEvent("post_gate_tap", { path })}>
          Post a question
        </a>
        <p className="text-[12px] text-ink/50">You can post anonymously.</p>
      </div>
    </div>
  );
}
