"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/client";

type Notice = { id: string; slug: string; title: string };

/**
 * Low content moderation (Shimon, Dec 1 2026): when an admin paused someone's battle and we couldn't email them,
 * this tells them on their next visit (signed in, or the browser a guest posted from). Shown once.
 */
export function PausedNotice({ signedIn }: { signedIn: boolean }) {
  const [list, setList] = useState<Notice[]>([]);
  const path = usePathname();
  useEffect(() => {
    if (path.startsWith("/admin")) return;
    api<Notice[]>("/api/me/paused-notices")
      .then(setList)
      .catch(() => {});
    // Once per page load is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!list.length) return null;
  const close = () => {
    api("/api/me/paused-notices", { body: { ids: list.map((n) => n.id) } }).catch(() => {});
    setList([]);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Your battle was paused" className="fixed inset-0 z-[75] flex items-end justify-center bg-black/60 p-4 sm:items-center" data-testid="paused-notice">
      <div className="w-full max-w-md space-y-3 rounded-[24px] bg-white p-6 shadow-lift">
        <h2 className="text-[24px] leading-tight">Your battle was paused</h2>
        {list.map((n) => (
          <p key={n.id} className="text-[15px] font-medium text-ink">
            &ldquo;{n.title}&rdquo;
          </p>
        ))}
        <p className="text-[15px] text-ink/70">
          Your battle was paused because there was not enough content for voters to make a decision. Please relaunch it if you want to get more votes.
        </p>
        <a href={`/b/${list[0].slug}`} className="btn-primary block w-full !py-3 text-center text-[16px]" onClick={close}>
          See my battle
        </a>
        {!signedIn && (
          <a href="/post/quick" className="btn-outline block w-full !py-3 text-center text-[15px]" onClick={close}>
            Post it again with more details
          </a>
        )}
        <button type="button" className="block w-full py-2 text-center text-[14px] text-zinc-500" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
