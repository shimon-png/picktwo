import Link from "next/link";
import { lowContentList } from "@/server/services/low-content";
import { PauseButton } from "@/components/admin/PauseButton";

export const metadata = { title: "Low content moderation" };
export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Low content moderation (Shimon, Dec 1 2026): every new battle, newest first. Pause one that doesn't give voters
 * enough to decide; the poster gets an email (or a notice in their browser) asking them to relaunch it.
 */
export default async function LowContentPage({ searchParams }: { searchParams: Promise<{ page?: string; seeds?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const seeds = sp.seeds === "1";
  const { rows, more } = await lowContentList({ page, seeds });
  const q = (p: number, s = seeds) => `/admin/low-content?${s ? "seeds=1&" : ""}${p > 1 ? `page=${p}` : ""}`;
  return (
    <div className="space-y-4">
      <header className="space-y-1.5">
        <h1 className="text-[28px] leading-tight">Low content moderation</h1>
        <p className="text-sm text-zinc-500">
          Every new battle, newest first. Pause one that doesn&rsquo;t give voters enough to decide: it leaves the Vote deck, its page says
          &ldquo;Paused due to not enough content&rdquo;, and the poster is asked to relaunch it (by email, or in their browser if we have no email).
        </p>
        <Link href={q(1, !seeds)} className="chip !py-1 text-sm">
          {seeds ? "Hide seed battles" : "Show seed battles too"}
        </Link>
      </header>
      {rows.length === 0 ? (
        <p className="card p-5 text-center text-sm text-zinc-600">No battles yet.</p>
      ) : (
        <ul className="space-y-2" data-testid="low-content-list">
          {rows.map((r) => (
            <li key={r.id} className="card flex items-start gap-3 p-3.5" data-status={r.status}>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-zinc-500">
                  {fmt(r.createdAt)} · {r.poster ? `@${r.poster}` : "no username"}
                  {r.hasEmail ? "" : " · no email"}
                  {r.seed ? " · seed" : ""}
                  {r.flagged && <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">Blocked words</span>}
                </p>
                <Link href={`/b/${r.slug}`} className="block text-[15px] font-medium leading-snug text-ink hover:underline">
                  {r.title}
                </Link>
                {r.context && <p className="line-clamp-2 text-[13px] text-zinc-600">{r.context}</p>}
                <p className="text-[13px] text-zinc-600">
                  <span className="text-a">A</span> {r.a} · <span className="text-b">B</span> {r.b}
                </p>
                <p className="text-xs text-zinc-500">
                  {r.photos} photo{r.photos === 1 ? "" : "s"} · {r.votes} vote{r.votes === 1 ? "" : "s"}
                  {r.status === "PAUSED" ? " · paused" : r.status !== "OPEN" ? ` · ${r.status.toLowerCase()}` : ""}
                </p>
              </div>
              <PauseButton id={r.id} status={r.status} />
            </li>
          ))}
        </ul>
      )}
      {more && (
        <Link href={q(page + 1)} className="btn-outline block w-full py-3 text-center">
          Show more
        </Link>
      )}
    </div>
  );
}
