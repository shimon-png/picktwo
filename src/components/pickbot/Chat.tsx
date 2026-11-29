import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { PickbotMark, PickbotWord } from "./PickbotMark";

/** Pickbot's face in the chat: the robot head (A/B eyes) in a round avatar, with an optional green "online" dot. */
export function PickbotAvatar({ className, online = false }: { className?: string; online?: boolean }) {
  return (
    <span className={cn("relative flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-soft", className)} aria-hidden>
      <PickbotMark className="size-[78%]" />
      {online && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-page bg-green" />}
    </span>
  );
}

/**
 * The chat window's title bar (Alex, Nov 29: "make it clear it's a bot"): avatar + PICKBOT wordmark + status line,
 * an optional back arrow, and an action on the right (Your questions / Delete).
 */
export function ChatHeader({ back, status = "Online", right, sticky = false }: { back?: string; status?: React.ReactNode; right?: React.ReactNode; sticky?: boolean }) {
  return (
    <div
      className={cn("-mx-4 flex items-center gap-2.5 border-b border-zinc-200 bg-white px-4 py-2.5", sticky && "sticky top-0 z-30")}
      data-testid="pickbot-chat-header"
    >
      {back && (
        <Link href={back} aria-label="Back" className="-ml-1.5 flex size-9 items-center justify-center rounded-full text-ink">
          <ChevronLeft className="size-6" />
        </Link>
      )}
      <PickbotAvatar className="size-11" online />
      <div className="min-w-0 flex-1 leading-tight">
        <PickbotWord className="block text-[16px]" />
        <span className="block truncate text-[12.5px] font-medium text-green">{status}</span>
      </div>
      {right}
    </div>
  );
}

/** A Pickbot chat bubble with its avatar (top-aligned, tail on the top left). */
export function BotBubble({ children, className, avatar = true }: { children: React.ReactNode; className?: string; avatar?: boolean }) {
  return (
    <div className={cn("flex items-start gap-2", className)}>
      {avatar ? <PickbotAvatar className="mt-0.5" /> : <span className="w-7 shrink-0" />}
      <div className="max-w-[85%] rounded-[18px] rounded-tl-[4px] bg-white px-3.5 py-2.5 text-[15px] leading-snug text-ink shadow-soft">{children}</div>
    </div>
  );
}

/** The bright chat window every Pickbot page sits in (Alex, Nov 29): light tokens + the lavender → sky wash behind it. */
export function PickbotScreen({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("pb-light", className)}>
      {children}
    </div>
  );
}
