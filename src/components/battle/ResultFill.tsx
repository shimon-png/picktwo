import { BadgeCheck, Lock, UserRound } from "lucide-react";
import type { LikeYou } from "@/lib/like-you";
import { cn } from "@/lib/utils";

type Score = { a: number; b: number; total: number };

/**
 * Deck result (Alex, Dec 2 2026, option 2 of 5 in /mnt/project-files/previews/results-options/): after a pick both
 * answers stay side by side and each fills up from the bottom to its share, with a big % on it. The side the person
 * picked gets a "Your vote" dot, whether it's the bigger or the smaller side.
 */
export function ResultFill({
  side,
  label,
  photo,
  score,
  mine,
}: {
  side: "A" | "B";
  label: string;
  photo: boolean;
  score: Score;
  mine: boolean;
}) {
  const p = side === "A" ? score.a : score.b;
  const other = side === "A" ? score.b : score.a;
  const votes = Math.round((p / 100) * score.total);
  return (
    <span
      className={cn("result-fill pointer-events-none absolute inset-0 z-20 flex flex-col overflow-hidden rounded-[14px] [container-type:size]", !photo && (side === "A" ? "optcard optcard-a" : "optcard optcard-b"))}
    >
      <span
        className={cn("result-fill-bar absolute inset-x-0 bottom-0 transition-[height] duration-700 ease-out", side === "A" ? "bg-a" : "bg-b")}
        style={{ height: `${p}%`, opacity: photo ? 0.72 : 0.85 }}
      />
      <span className="relative flex h-full flex-col p-2.5" style={{ color: photo ? "#fff" : "#1d1a2e" }}>
        {/* Same height either way, so both labels line up (and the A/B badge on a photo stays clear). */}
        {!mine && <span className="h-[26px] shrink-0" />}
        {/* Sizes follow the card's height (cqh): long titles leave a short card, and the label must never run into the %. */}
        {mine && (
          <span className="flex items-center gap-1.5 self-start rounded-full py-1 pl-1.5 pr-2.5 text-[12px] font-bold shadow-soft" style={{ background: "#1d1a2e", color: "#fff" }}>
            {/* Literal colours: the Arcade theme remaps `white` to the night panel. */}
            <span className="size-3 rounded-full" style={{ background: "#fff", boxShadow: `0 0 0 3px ${side === "A" ? "var(--color-a)" : "var(--color-b)"}` }} />
            Your vote
          </span>
        )}
        <span
          className={cn("optcard-label mt-1.5 line-clamp-2 shrink-0 text-[min(17px,9cqh)] leading-tight", photo && "[text-shadow:0_1px_6px_rgba(0,0,0,.6)]")}
        >
          {label}
        </span>
        <span className={cn("mt-auto font-display text-[min(52px,24cqh)] leading-none tabular-nums", photo && "[text-shadow:0_2px_10px_rgba(0,0,0,.45)]")} style={{ color: "inherit" }}>
          {p}%
        </span>
        <span className={cn("mt-1 text-[12px] font-semibold", photo && "[text-shadow:0_1px_6px_rgba(0,0,0,.6)]")}>
          {p > other ? "Crowd's pick" : `${votes.toLocaleString()} vote${votes === 1 ? "" : "s"}`}
        </span>
      </span>
    </span>
  );
}

/** Under the two answers: "people like you" and Experts as candy tiles, each with the share that picked the person's side. */
export function ResultTiles({
  side,
  everyone,
  experts,
  likeYou,
  onUnlock,
}: {
  side: "A" | "B";
  everyone: Score;
  experts?: Score | null;
  likeYou?: LikeYou | null;
  onUnlock?: (q: "sex" | "age") => void;
}) {
  const pick = (s: Score) => (side === "A" ? s.a : s.b);
  const tiles: React.ReactNode[] = [];
  if (likeYou?.kind === "score")
    tiles.push(
      <Tile key="you" tone="qtile-5" icon={<UserRound className="size-3.5" aria-hidden />} title={likeYou.label} p={pick(likeYou)} />,
    );
  else if (likeYou?.kind === "locked")
    tiles.push(
      <button
        key="you"
        type="button"
        data-nodrag
        className="qtile qtile-5 !min-h-0 !flex-col !items-start !justify-center !gap-0 !px-3 !py-2 !text-left text-[12px] text-[#1d1a2e]"
        onClick={() => onUnlock?.(likeYou.question)}
      >
        <span className="flex items-center gap-1 font-semibold">
          <Lock className="size-3.5" aria-hidden /> People like you
        </span>
        <span className="mt-0.5 block font-semibold underline underline-offset-2">{likeYou.label}</span>
      </button>,
    );
  if (experts && experts.total > 0)
    tiles.push(<Tile key="pro" tone="qtile-4" icon={<BadgeCheck className="size-3.5" aria-hidden />} title="Experts" p={pick(experts)} />);
  return (
    <div className="mt-3" aria-live="polite">
      {tiles.length > 0 && <div className={cn("grid gap-2", tiles.length > 1 ? "grid-cols-2" : "grid-cols-1")}>{tiles}</div>}
      <p className={cn("text-center text-[12px] text-zinc-500", tiles.length > 0 && "mt-1.5")}>
        Everyone · {everyone.total.toLocaleString()} vote{everyone.total === 1 ? "" : "s"}
      </p>
    </div>
  );
}

function Tile({ tone, icon, title, p }: { tone: string; icon: React.ReactNode; title: string; p: number }) {
  return (
    <div className={cn("qtile !min-h-0 !flex-col !items-start !justify-center !gap-0 !px-3 !py-2 !text-left text-[12px] text-[#1d1a2e]", tone)}>
      <div className="flex items-center gap-1 font-semibold">
        {icon}
        <span className="truncate">{title}</span>
      </div>
      <div className="mt-0.5 flex items-baseline gap-1.5">
        <span className="font-display text-[24px] leading-none tabular-nums">{p}%</span>
        <span className="font-semibold">{p >= 50 ? "with you" : "picked yours"}</span>
      </div>
    </div>
  );
}
