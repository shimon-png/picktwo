import type { TopNumbers } from "@/server/services/brain-top";
import type { BrainListKind } from "@/server/services/brain-lists";
import { TrendChart, type TrendMetric } from "./charts-client";

/**
 * Page views per voter and per sign-up over time (Shimon, Dec 1 2026), a Brain top-screen section. Same New York days
 * and Clean/All scope as Day by day (`dailyNumbers().pageviews` = page_view events). Each day is a dot; the dashed line
 * is the 7-day average. Per voter = page views ÷ people who voted that day; per sign-up = page views ÷ sign-ups.
 */
export function PageViewsTrend({ daily, listHref }: { daily: TopNumbers["daily"]; listHref: (kind: BrainListKind, day?: string) => string }) {
  const days = [...daily].reverse();
  const avg = (num: (d: (typeof days)[number]) => number, den: (d: (typeof days)[number]) => number) => {
    const done = days.slice(0, -1).slice(-7); // last 7 full days
    const n = done.reduce((s, d) => s + num(d), 0);
    const k = done.reduce((s, d) => s + den(d), 0);
    return k ? n / k : null;
  };
  const point = (d: (typeof days)[number], value: number | null, kind: BrainListKind) => ({ day: d.day, value, href: listHref(kind, d.day), visitors: d.visitors, votes: d.votes, signups: d.signups });
  const metrics: TrendMetric[] = [
    { key: "pvVoter", label: "Page views per voter", fmt: "dec1", points: days.map((d) => point(d, d.voters ? d.pageviews / d.voters : null, "voters")) },
    { key: "pvSignup", label: "Page views per sign-up", fmt: "dec1", points: days.map((d) => point(d, d.signups ? d.pageviews / d.signups : null, "signups")) },
    { key: "pv", label: "Page views", fmt: "int", points: days.map((d) => point(d, d.pageviews, "visitors")) },
  ];
  const pvv = avg((d) => d.pageviews, (d) => d.voters);
  const pvs = avg((d) => d.pageviews, (d) => d.signups);
  return (
    <section id="page-views" className="card scroll-mt-16 space-y-3 p-4" data-testid="pageviews-trend">
      <div>
        <h2 className="font-sans font-medium">Page views per voter and per sign-up</h2>
        <p className="text-xs text-zinc-500">
          Last 7 full days: <b className="text-ink">{pvv == null ? "—" : pvv.toFixed(1)}</b> page views per voter ·{" "}
          <b className="text-ink">{pvs == null ? "—" : pvs.toFixed(1)}</b> page views per sign-up.
        </p>
      </div>
      <TrendChart metrics={metrics} initial="pvVoter" />
      <p className="text-[11px] text-zinc-500">
        New York days (today so far on the right). Page views = every screen opened, by people and guests. Per voter = page views ÷ people who voted that day;
        per sign-up = page views ÷ sign-ups that day (days with no sign-ups have no dot). Lower per sign-up means fewer pages for each new account. The dashed line is the
        7-day average; the same numbers are columns in Day by day.
      </p>
    </section>
  );
}
