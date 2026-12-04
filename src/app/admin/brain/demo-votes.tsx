import type { TopNumbers } from "@/server/services/brain-top";
import type { BrainListKind } from "@/server/services/brain-lists";
import { TrendChart, type TrendMetric } from "./charts-client";

/**
 * Votes from people with demographics over time (Shimon, Dec 4 2026), a Brain top-screen section. Same New York days
 * and Clean/All scope as Day by day (`topNumbers().daily.demoVotes`): votes by people whose sex AND age range we know
 * now, so past days rise when someone answers. Each day is a dot; the dashed line is the 7-day average.
 */
export function DemoVotesTrend({ daily, listHref }: { daily: TopNumbers["daily"]; listHref: (kind: BrainListKind, day?: string) => string }) {
  const days = [...daily].reverse();
  const done = days.slice(0, -1).slice(-7); // last 7 full days
  const sum = (f: (d: (typeof days)[number]) => number) => done.reduce((s, d) => s + f(d), 0);
  const weekDemo = sum((d) => d.demoVotes);
  const weekVotes = sum((d) => d.votes);
  const point = (d: (typeof days)[number], value: number | null) => ({ day: d.day, value, href: listHref("votes", d.day), visitors: d.visitors, votes: d.votes, signups: d.signups });
  const metrics: TrendMetric[] = [
    { key: "demoVotes", label: "Votes from people with demographics", fmt: "int", points: days.map((d) => point(d, d.demoVotes)) },
    { key: "demoShare", label: "Share of all votes", fmt: "pct0", points: days.map((d) => point(d, d.votes ? d.demoVotes / d.votes : null)) },
  ];
  return (
    <section id="demo-votes" className="card scroll-mt-16 space-y-3 p-4" data-testid="demovotes-trend">
      <div>
        <h2 className="font-sans font-medium">Votes from people with demographics</h2>
        <p className="text-xs text-zinc-500">
          Last 7 full days: <b className="text-ink">{weekDemo.toLocaleString()}</b> votes ·{" "}
          <b className="text-ink">{weekVotes ? `${Math.round((100 * weekDemo) / weekVotes)}%` : "—"}</b> of all votes.
        </p>
      </div>
      <TrendChart metrics={metrics} initial="demoVotes" />
      <p className="text-[11px] text-zinc-500">
        New York days (today so far on the right). Votes by people whose sex and age range we know now (profile or about-you card). Once someone tells us, all their
        earlier votes count too, so past days can go up. The dashed line is the 7-day average; the same number is a column in Day by day.
      </p>
    </section>
  );
}
