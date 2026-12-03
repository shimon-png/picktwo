import { Bot, Sparkles } from "lucide-react";
import { earlyLine, predictionLine, type FreshInfo } from "@/lib/fresh";
import { cn } from "@/lib/utils";

/**
 * Fresh battles test (Shimon, Dec 3 2026; lib/fresh.ts): under a low vote count, "First 3 votes in. Results usually
 * settle around 20." plus Pickbot's guess at the split, always labelled as a guess. Nothing once the count reaches the
 * target, or for battles outside the "on" group (`fresh` null).
 */
export function EarlyNote({ total, fresh, labelA, labelB, onPhoto, owner, className }: { total: number; owner?: boolean; fresh: FreshInfo | null | undefined; labelA: string; labelB: string; onPhoto?: boolean; className?: string }) {
  if (!fresh) return null;
  const early = earlyLine(total, fresh.target, owner);
  if (!early) return null;
  const guess = predictionLine(fresh.prediction, labelA, labelB);
  // Literal colours on photos: the Arcade theme remaps `white` to the night panel.
  const style = onPhoto ? { color: "rgba(255,255,255,.85)" } : undefined;
  return (
    <span className={cn("mt-2 flex flex-col gap-1 text-[12px] leading-snug", !onPhoto && "text-zinc-600", className)} style={style} data-testid="early-note">
      <span className="flex items-start gap-1.5">
        <Sparkles className="mt-px size-3.5 shrink-0" aria-hidden />
        {early}
      </span>
      {guess && (
        <span className="flex items-start gap-1.5">
          <Bot className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            {guess} <span className="opacity-75">(AI guess, not votes)</span>
          </span>
        </span>
      )}
    </span>
  );
}
