import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { User } from "@/server/db/schema";
import { askingFor } from "@/server/services/asking";

/**
 * You → Pickbot (Alex, Dec 1 2026): new questions this person might ask, written from what they voted on and what
 * people like them voted on (the same AI-written, once-a-day "people like you are asking" set as the deck card, preset
 * bank as the fallback). Their old questions live behind the small Archive link. Candy tiles, no lime (that's the
 * "Ask a question" button's).
 */
export async function PickbotSuggestions({ user }: { user: User }) {
  const card = await askingFor({ user, deviceId: null }, { ai: true, always: true }).catch(() => null);
  const items = (card?.rounds[0] ?? []).slice(0, 4);
  if (!items.length) return <p className="text-[13px] text-ink/60">Stuck on a choice? Pickbot answers for you, using your taste profile.</p>;
  return (
    <ul className="grid gap-2" data-testid="pickbot-suggestions">
      {items.map((it, i) => (
        <li key={it.id}>
          <Link
            href={it.id.startsWith("ai_") ? `/ask?q=${encodeURIComponent(it.q)}` : `/ask?preset=${encodeURIComponent(it.id)}`}
            className={`qtile qtile-soft qtile-${(i % 6) + 1} !justify-start !rounded-[14px] px-3.5 py-2.5 !text-left text-[14px]`}
            data-testid="pickbot-suggestion"
          >
            <span className="flex-1 leading-snug">{it.q}</span>
            <ChevronRight className="size-4 shrink-0 opacity-50" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PickbotSuggestionsSkeleton() {
  return (
    <ul className="grid gap-2" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <li key={i} className={`qtile qtile-soft qtile-${i} h-[46px] animate-pulse opacity-50`} />
      ))}
    </ul>
  );
}
