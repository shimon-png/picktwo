import Link from "next/link";
import { cn } from "@/lib/utils";
import { listResults, type ResultsSort } from "@/server/services/results";

export const metadata = { title: "All results", description: "See how the crowd voted on every battle." };
export const dynamic = "force-dynamic";

/**
 * All battles and how the crowd voted (Shimon, Dec 1 2026). The voting card on /b/[slug] still hides the split until
 * you pick; this page is the separate place to browse results. Data: services/results.ts.
 */
export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ sort?: string; page?: string }> }) {
  const sp = await searchParams;
  const sort: ResultsSort = sp.sort === "new" ? "new" : "top";
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, more } = await listResults({ sort, page });
  const href = (s: ResultsSort, p = 1) => `/results?sort=${s}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <div className="space-y-5 pb-8">
      <header className="space-y-2 pt-1">
        <h1 className="text-[32px] leading-none">All results</h1>
        <p className="text-[14px] text-zinc-500">How the crowd voted on every battle. Tap one to vote yourself.</p>
        <nav className="flex gap-1.5" aria-label="Sort">
          {(
            [
              ["top", "Most votes"],
              ["new", "Newest"],
            ] as const
          ).map(([s, l]) => (
            <Link key={s} href={href(s)} className={cn("chip !py-1 text-sm", sort === s && "chip-on")} aria-current={sort === s ? "page" : undefined}>
              {l}
            </Link>
          ))}
        </nav>
      </header>

      {rows.length === 0 ? (
        <p className="card p-5 text-center text-sm text-zinc-600">No results yet.</p>
      ) : (
        <ul className="space-y-2.5" data-testid="results-list">
          {rows.map((r) => {
            const total = r.votesA + r.votesB;
            const pa = Math.round((100 * r.votesA) / total);
            const pb = 100 - pa;
            return (
              <li key={r.slug}>
                <Link href={`/b/${r.slug}`} className="card block space-y-2.5 p-4">
                  <p className="text-[16px] font-medium leading-snug text-ink">{r.title}</p>
                  {(
                    [
                      [r.a, pa, "bg-accent", pa >= pb],
                      [r.b, pb, "bg-b", pb > pa],
                    ] as const
                  ).map(([label, pct, bar, lead], i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3 text-[14px]">
                        <span className={cn("min-w-0 truncate", lead ? "font-semibold text-ink" : "text-zinc-600")}>{label}</span>
                        <span className={cn("tabular-nums", lead ? "font-semibold text-ink" : "text-zinc-500")}>{pct}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden>
                        <div className={cn("h-full rounded-full", bar)} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  ))}
                  <p className="text-[12px] text-zinc-500">
                    {total} vote{total === 1 ? "" : "s"} · {r.open ? "Live" : "Closed"}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {more && (
        <Link href={href(sort, page + 1)} className="btn-outline block w-full py-3 text-center" scroll={false}>
          Show more
        </Link>
      )}
    </div>
  );
}
