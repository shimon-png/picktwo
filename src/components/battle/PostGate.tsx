"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Mail, PenLine } from "lucide-react";
import { ApiError } from "@/lib/client";
import { logEvent } from "@/lib/events";
import { OneTapSignup } from "@/components/auth/OneTapSignup";

/**
 * "Post a question to keep voting" A/B test (services/post-gate.ts). Any vote surface calls `openPostGate()` when the
 * server says so (a vote response's `postGate`, or a refused vote: POST_REQUIRED); the one <PostGateWall /> in the
 * layout listens and covers the page with a wall that can't be closed, leading to the quick form at /post/quick.
 *
 * Mode "email" (gate timing × email lock test, services/gate-email-rules.ts): a guest in an "email required" group
 * who already posted gets an email box they can't close instead (EMAIL_REQUIRED); giving the email signs them in
 * and reloads the page, so voting goes on.
 */
const EVENT = "cp:post-gate";
type Mode = "post" | "email";

export function openPostGate(delayMs = 0, mode: Mode = "post") {
  setTimeout(() => window.dispatchEvent(new CustomEvent<Mode>(EVENT, { detail: mode })), delayMs);
}

/** True when a vote error means "post first" (or "give your email first"); opens the wall too. */
export function handlePostRequired(e: unknown): boolean {
  if (e instanceof ApiError && (e.code === "POST_REQUIRED" || e.code === "EMAIL_REQUIRED")) {
    openPostGate(0, e.code === "EMAIL_REQUIRED" ? "email" : "post");
    return true;
  }
  return false;
}

/** Opens the wall as soon as the page loads (the Vote page, for someone already past the limit). */
export function OpenPostGate({ mode = "post" }: { mode?: Mode }) {
  useEffect(() => openPostGate(300, mode), [mode]);
  return null;
}

export function PostGateWall({ initialOpen = false }: { initialOpen?: boolean }) {
  const [mode, setMode] = useState<Mode | null>(initialOpen ? "post" : null);
  const path = usePathname();
  useEffect(() => {
    const on = (e: Event) => setMode((e as CustomEvent<Mode>).detail === "email" ? "email" : "post");
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (mode) logEvent(mode === "email" ? "email_gate_shown" : "post_gate_shown", { path });
  }, [mode, path]);
  if (!mode || path.startsWith("/post")) return null;
  if (mode === "email") return <EmailWall next={path || "/vote"} />;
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

export const EMAIL_REQUIRED_HEADLINE = {
  badge: "One last step",
  title: "Enter your email to keep voting",
  sub: "We’ll email you how people voted on your question. Your question stays anonymous.",
};

/** "Enter your email to keep voting" after a guest posted (email-required groups). Can't be closed. */
function EmailWall({ next }: { next: string }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Enter your email to keep voting" className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" data-testid="email-gate">
      <div className="w-full max-w-md space-y-3 rounded-[24px] bg-white p-6 shadow-lift">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-900 text-accent" aria-hidden>
          <Mail className="size-7" />
        </span>
        <OneTapSignup next={next} emailOnly headline={EMAIL_REQUIRED_HEADLINE} />
      </div>
    </div>
  );
}
