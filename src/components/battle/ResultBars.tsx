import { BadgeCheck, Lock, UserRound, Users } from "lucide-react";
import type { LikeYou } from "@/lib/like-you";
import { cn } from "@/lib/utils";

type Score = { a: number; b: number; total: number };

/**
 * Result bars on the picked photo: how many picked this side, for everyone and (once there are
 * expert votes) for Expert+ voters, like an audience score next to a critics score.
 */
// Literal colours on photos: the Arcade theme remaps `white` to the night panel.
const ON_PHOTO = { strong: { color: "rgba(255,255,255,.95)" }, soft: { color: "rgba(255,255,255,.75)" }, track: { background: "rgba(255,255,255,.25)" } };

export function ResultBars({
  side,
  everyone,
  experts,
  likeYou,
  onUnlock,
  onPhoto,
  big,
}: {
  side: "A" | "B";
  everyone: Score | null;
  experts?: Score | null;
  /** "People like you" (lib/like-you.ts): a lime row, or a locked row that reopens the missing about-you card. */
  likeYou?: LikeYou | null;
  onUnlock?: (q: "sex" | "age") => void;
  onPhoto: boolean;
  /** Vote deck + battle page result (Alex, Dec 2 2026, option 1): bigger numbers and bars, the vote count beside the
   * group name instead of a line under each bar. */
  big?: boolean;
}) {
  const rows = [
    everyone && { key: "all", title: "Everyone", icon: <Users className="size-3.5" aria-hidden />, s: everyone },
    likeYou?.kind === "score" && { key: "you", title: likeYou.label, icon: <UserRound className="size-3.5" aria-hidden />, s: likeYou, lime: true },
    experts && experts.total > 0 && { key: "pro", title: "Experts", icon: <BadgeCheck className="size-3.5 text-amber-300" aria-hidden />, s: experts },
  ].filter(Boolean) as { key: string; title: string; icon: React.ReactNode; s: Score; lime?: boolean }[];
  // Bar colours: Everyone in the side's colour, people like you violet, Experts amber (no lime: action buttons only).
  const barClass = (key: string) => (key === "you" ? "bg-violet" : key === "pro" ? "bg-amber" : side === "A" ? "bg-a" : "bg-b");
  if (!rows.length && likeYou?.kind !== "locked") return null;
  return (
    <span className={cn("mt-2 flex flex-col", big ? "gap-3" : "gap-2")} aria-live="polite">
      {rows.map(({ key, title, icon, s }) => {
        const p = side === "A" ? s.a : s.b;
        if (big)
          return (
            <span key={key} className="block">
              <span className={cn("flex items-baseline gap-1.5 text-[13px] font-semibold", !onPhoto && "text-zinc-600")} style={onPhoto ? ON_PHOTO.strong : undefined}>
                <span className="self-center">{icon}</span>
                {title}
                <span className={cn("text-[11px] font-normal tabular-nums", !onPhoto && "text-zinc-500")} style={onPhoto ? ON_PHOTO.soft : undefined}>
                  · {s.total.toLocaleString()} vote{s.total === 1 ? "" : "s"}
                </span>
                <span className="ml-auto font-display text-[30px] leading-none tabular-nums text-current">{p}%</span>
              </span>
              <span className={cn("mt-1 block h-2.5 overflow-hidden rounded-full", !onPhoto && "bg-black/10")} style={onPhoto ? ON_PHOTO.track : undefined}>
                <span className={cn("block h-full rounded-full transition-[width] duration-700 ease-out", barClass(key))} style={{ width: `${p}%` }} />
              </span>
            </span>
          );
        return (
          <span key={key} className="block">
            <span className={cn("flex items-baseline gap-1.5 text-[12px] font-medium", !onPhoto && "text-zinc-600")} style={onPhoto ? ON_PHOTO.strong : undefined}>
              {icon}
              {title}
              <span className="ml-auto font-display text-[26px] leading-none tabular-nums text-current">{p}%</span>
            </span>
            <span className={cn("mt-1 block h-2 overflow-hidden rounded-full", !onPhoto && "bg-black/10")} style={onPhoto ? ON_PHOTO.track : undefined}>
              <span
                className={cn("block h-full rounded-full transition-[width] duration-700 ease-out", barClass(key))}
                style={{ width: `${p}%` }}
              />
            </span>
            <span className={cn("mt-0.5 block text-[11px] tabular-nums", !onPhoto && "text-zinc-500")} style={onPhoto ? ON_PHOTO.soft : undefined}>
              {p}% picked this · {s.total.toLocaleString()} vote{s.total === 1 ? "" : "s"}
            </span>
          </span>
        );
      })}
      {likeYou?.kind === "locked" && (
        <span className={cn("flex items-center gap-1.5 text-[12px] font-medium", !onPhoto && "text-zinc-600")} style={onPhoto ? ON_PHOTO.strong : undefined}>
          <Lock className="size-3.5" aria-hidden />
          People like you
          {onUnlock ? (
            <button type="button" data-nodrag className="ml-auto font-semibold underline underline-offset-2" onClick={() => onUnlock(likeYou.question)}>
              {likeYou.label}
            </button>
          ) : (
            <span className="ml-auto">{likeYou.label}</span>
          )}
        </span>
      )}
    </span>
  );
}
