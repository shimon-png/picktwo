/**
 * Fresh battles test on Brain → Experiments (Shimon, Dec 3 2026; lib/fresh.ts, services/fresh-stats.ts): the card's
 * summary, plus the totals and the day-by-day table by posting day × group.
 */
import type { FreshStats } from "@/server/services/fresh-stats";
import { avg, type FreshArmStats } from "@/server/services/fresh-stats-rules";
import { testBadge, type TestArm } from "@/server/services/brain-top-rules";
import type { TestSummary } from "./tests";
import { Rows } from "./ui";

const one = (v: number | null) => (v == null ? "—" : v.toFixed(1));
const rate = (x: number, n: number) => (n ? `${Math.round((100 * x) / n)}%` : "—");
const mins = (v: number | null) => (v == null ? "—" : v < 1 ? "<1 min" : v < 120 ? `${Math.round(v)} min` : `${(v / 60).toFixed(1)} h`);
const pv = (p: number | null) => (p == null ? "no p yet" : p < 0.05 ? `real difference (p = ${p < 0.001 ? "<0.001" : p.toFixed(3)})` : `could be chance (p = ${p.toFixed(2)})`);
const lift = (base: number | null, test: number | null) => (base == null || test == null || base === 0 ? null : (test - base) / base);

/** Smaller than the usual 300: real battles come in tens a day, not thousands of visitors. */
const MIN_BATTLES = 60;

export function freshSummary(fs: FreshStats): TestSummary {
  const arms: TestArm[] = [
    { label: `Holdout (${fs.holdoutPct}% of battles)`, people: fs.total.holdout.n60, value: avg(fs.total.holdout.votes60, fs.total.holdout.n60) },
    { label: "Early states + boost + AI guess", people: fs.total.on.n60, value: avg(fs.total.on.votes60, fs.total.on.n60) },
  ];
  const started = fs.total.on.battles + fs.total.holdout.battles > 0;
  return {
    id: "fresh",
    name: "Fresh battles: faster first votes",
    about: `People who post a question want answers fast. For a real person’s new battle we now (1) show low counts as “First 3 votes in. Results usually settle around ${fs.target}.” instead of a bare “3 votes”, (2) move it near the top of everyone’s Vote deck for its first ${fs.boost.hours} hour${fs.boost.hours === 1 ? "" : "s"} while it has under ${fs.boost.votes} votes (up to ${fs.boost.slots} per deck load), and (3) show Pickbot’s guess at the split, labelled as an AI guess, until real votes reach ${fs.target}. ${fs.holdoutPct}% of new battles, picked at random when posted, get none of it. Our bet: more votes in the first hour, a first vote within 10 minutes more often, and posters coming back the next day. Caveat: boosted battles take deck spots from other battles, holdout ones included, so the gap in votes may look a bit bigger than the real gain overall.`,
    who: `Real people’s battles posted since the test started (stamped at posting), ${fs.holdoutPct}% holdout`,
    metric: "votes in the first hour per battle",
    fmt: (v) => v.toFixed(1),
    arms,
    lift: lift(arms[0].value, arms[1].value),
    p: fs.p.votes60,
    badge: testBadge({ on: fs.on && started, arms, p: fs.p.votes60 }, MIN_BATTLES),
    live: fs.on,
  };
}

function cells(s: FreshArmStats) {
  return [s.battles, one(avg(s.votes10, s.n10)), one(avg(s.votes60, s.n60)), one(avg(s.votes24, s.n24)), rate(s.first10, s.n10), mins(s.medianFirst), rate(s.posterBack, s.posterKnown)];
}
const HEAD = ["Battles", "Votes in 10 min", "Votes in 1st hour", "Votes in 24h", "First vote within 10 min", "Median time to first vote", "Poster came back next day"];

export function FreshResults({ fs }: { fs: FreshStats }) {
  const t = fs.total;
  return (
    <div className="space-y-3">
      <Rows
        head={["Group", ...HEAD]}
        rows={[
          [<span key="h" className="text-zinc-500">Holdout ({fs.holdoutPct}%)</span>, ...cells(t.holdout)],
          [<span key="o" className="font-medium">With the features</span>, ...cells(t.on)],
        ]}
      />
      <p className="text-xs text-zinc-500">
        Votes in the first hour: {pv(fs.p.votes60)}. First vote within 10 min: {pv(fs.p.first10)}. Poster came back next day: {pv(fs.p.posterBack)}.
        {fs.prediction.judged > 0 && ` AI guess vs the real split (${fs.prediction.judged} battles with 20+ votes): off by ${one(fs.prediction.miss)} points on average.`}
      </p>
      <div>
        <h3 className="font-sans text-sm font-medium">Day by day (by posting day, New York time)</h3>
        <p className="text-[11px] text-zinc-500">
          Each window counts a battle only once it&apos;s over (10 min, 1 hour, 24 hours after posting; the poster&apos;s next day finished). Real votes only: no seed votes, flagged votes or admins.
        </p>
        <Rows
          head={["Day", "Group", ...HEAD]}
          rows={fs.daily.flatMap((d) => [
            [d.day, <span key="h" className="text-zinc-500">Holdout</span>, ...cells(d.holdout)],
            ["", <span key="o" className="font-medium">With features</span>, ...cells(d.on)],
          ])}
        />
      </div>
    </div>
  );
}
