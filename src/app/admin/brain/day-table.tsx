/**
 * Day by day, as a table (Alex, Nov 28 2026: "the most important one", back at the top of the Brain after the cleanup
 * had moved it behind a button on the Trends tab). Rows come from `topNumbers().daily` (same `dailyNumbers()` counting).
 */
import Link from "next/link";
import type { BrainListKind } from "@/server/services/brain-lists";
import type { TopNumbers } from "@/server/services/brain-top";
import { Delta, Rate, Ratio, Rows, dayBreakEven, ratio } from "./ui";

export function DayTable({ daily, ue, listHref, days, trendsHref }: { daily: TopNumbers["daily"]; ue: TopNumbers["ue"]; listHref: (kind: BrainListKind, day?: string) => string; days: number; trendsHref: string }) {
  const rows = daily.slice(0, days === 1 ? 2 : days + 1);
  return (
    <section id="day-by-day" className="card scroll-mt-16 space-y-2 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="mr-auto font-sans font-medium">Day by day</h2>
        <Link href={trendsHref} className="text-xs text-accent">
          Chart it ›
        </Link>
      </div>
      <Rows
        head={["Day", "Visitors (people)", "Visits", "Sign-ups", "Sign-up rate", "Votes", "Votes from people with demographics", "Voters (people)", "New visitors", "Return visitors", "Visit → first vote", "Votes per voter", "Votes per visitor", "Page views", "Page views per voter", "Page views per sign-up", "Battles posted", "Used Pickbot (people)", "Break-even per visitor"]}
        rows={rows.map((d, i) => {
          const prev = rows[i + 1] ?? daily[i + 1];
          const cell = (kind: BrainListKind, now: number, before: number | undefined) =>
            now > 0 ? (
              <Link key={kind + now} href={listHref(kind, d.day)} className="underline decoration-ink/20 underline-offset-2 hover:decoration-accent">
                <Delta now={now} prev={before} />
              </Link>
            ) : (
              <Delta key={kind} now={now} prev={before} />
            );
          return [
            d.day,
            cell("visitors", d.visitors, prev?.visitors),
            cell("visitors", d.visits, prev?.visits),
            cell("signups", d.signups, prev?.signups),
            <Rate key="sur" now={ratio(d.signups, d.visitors)} prev={prev && ratio(prev.signups, prev.visitors)} />,
            cell("votes", d.votes, prev?.votes),
            <span key="dv" className="whitespace-nowrap">
              <Delta now={d.demoVotes} prev={prev?.demoVotes} />
              {d.votes > 0 && <span className="ml-1 text-[11px] text-zinc-500">{Math.round((100 * d.demoVotes) / d.votes)}%</span>}
            </span>,
            cell("voters", d.voters, prev?.voters),
            <Delta key="nv" now={d.newVisitors} prev={prev?.newVisitors} />,
            <Delta key="rv" now={d.returnVisitors} prev={prev?.returnVisitors} />,
            <Rate key="fv" now={ratio(d.firstVoted, d.newVisitors)} prev={prev && ratio(prev.firstVoted, prev.newVisitors)} />,
            <Ratio key="vpv" now={ratio(d.votes, d.voters)} prev={prev && ratio(prev.votes, prev.voters)} />,
            <Ratio key="vpvis" now={ratio(d.votes, d.visitors)} prev={prev && ratio(prev.votes, prev.visitors)} />,
            <Delta key="pv" now={d.pageviews} prev={prev?.pageviews} />,
            <Ratio key="pvv" now={ratio(d.pageviews, d.voters)} prev={prev && ratio(prev.pageviews, prev.voters)} />,
            <Ratio key="pvs" now={ratio(d.pageviews, d.signups)} prev={prev && ratio(prev.pageviews, prev.signups)} />,
            cell("battles", d.posts, prev?.posts),
            cell("askers", d.pickbot, prev?.pickbot),
            dayBreakEven(ue, d),
          ];
        })}
      />
      <p className="text-xs text-zinc-500">
        New York days, newest first; the top row is today so far. Tap any number to see who or what is behind it. The small number is the change from
        the day before. Visitors and Voters are people, so someone active on two days counts on both. Votes from people with demographics = that day&apos;s votes by people whose sex and age range we know now (profile or about-you card), with the share of all votes; once someone tells us, all their earlier votes count too, so past days can go up. Votes per voter = votes ÷ people who voted that day;
        votes per visitor = votes ÷ everyone who visited. Sign-up rate = sign-ups ÷ visitors that day (the small number is the change in percentage points). New visitors = people whose first visit ever was that day; Return visitors = people who visited that day and had first visited on an earlier day; Visit → first vote = the share of them who cast their first vote that same day. Page views = pages opened that day (every screen, people and guests); per voter = page views ÷ people who voted that day, per sign-up = page views ÷ sign-ups that day (— when there were none). Used Pickbot = people who asked Pickbot a question or a follow-up that day. Break-even per visitor = that day&apos;s visitors, visits, votes and sign-ups run through Unit
        economics (same prices and serving cost).
      </p>
    </section>
  );
}
