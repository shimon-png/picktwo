import { votesPerHourStats } from "@/server/services/votes-per-hour";
import type { BrainView } from "@/server/services/brain";
import { VotesPerHourChart } from "./votes-per-hour-chart";
import { Rows } from "./ui";

const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const num = (v: number | null | undefined) => (v == null ? "—" : v >= 10 ? v.toFixed(0) : v.toFixed(1));

/**
 * Brain top-screen section (Shimon, Dec 2 2026): how many votes the average real person's battle gets per hour since
 * it was posted, one line per posting day (last 14 New York days). Data: services/votes-per-hour.ts.
 */
export async function VotesPerHour({ view }: { view: BrainView }) {
  const { lines, maxHours } = await votesPerHourStats(view);
  const at = (l: (typeof lines)[number], h: number) => l.points[h - 1]?.cum;
  return (
    <section id="votes-per-hour" className="card scroll-mt-16 space-y-3 p-4" data-testid="votes-per-hour">
      <div>
        <h2 className="font-sans font-medium">Votes per hour since posting (real people&apos;s battles)</h2>
        <p className="text-xs text-zinc-500">
          Each line is the battles real people posted on one day (each day its own colour; smoothed, tap Smooth for the raw hourly line): the average votes a battle got in each hour after it went up. Seed
          battles, seed votes and flagged votes are left out; a battle counts toward an hour only once that hour is over. The number on each day is how many
          battles it has; days with only 1–2 battles are thinner because they are noisy.
        </p>
      </div>
      <VotesPerHourChart lines={lines} maxHours={maxHours} />
      <Rows
        head={["Posted", "Battles", "Votes in 1st hour", "By 6h", "By 24h", "By 48h"]}
        rows={lines.map((l) => [fmtDay(l.day), l.battles, num(at(l, 1)), num(at(l, 6)), num(at(l, 24)), num(at(l, 48))])}
      />
      <p className="text-[11px] text-zinc-500">Average votes per battle by that hour (running total). — = no battle from that day is that old yet.</p>
    </section>
  );
}
