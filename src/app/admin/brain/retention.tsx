import { retentionStats } from "@/server/services/retention";
import type { BrainView } from "@/server/services/brain";
import type { Cohort, CurvePoint, Segment } from "@/server/services/retention-rules";
import { addDays } from "@/server/services/creators-rules";
import { Rows, ShowMore } from "./ui";

const SEG: Record<Segment, { label: string; color: string }> = {
  creators: { label: "Creators", color: "var(--color-b)" },
  // Bright lavender (the qtile-5 colour), readable on the light and the night theme.
  signedUp: { label: "Signed up", color: "#a991ff" },
  others: { label: "Everyone else", color: "var(--color-a)" },
};
const pct = (x: number | null, d = 0) => (x == null ? "—" : `${(100 * x).toFixed(d)}%`);
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Retention curves (Shimon, Dec 1 2026), at the bottom of the Brain top screen. Each cohort = people whose first day
 * using crowdpick was the same New York day; day N = share of them who used it again N days later. Thin lines = one
 * cohort (3+ people), thick = the average (weighted by cohort size, complete days only). Creators = ever posted a real
 * battle or asked Pickbot; signed up = made an account (Shimon, Dec 3 2026); everyone else = neither, bounced ones
 * included. Creators and signed up overlap.
 */
export async function RetentionCurves({ view }: { view: BrainView }) {
  const r = await retentionStats(view);
  const cohortDays = [...new Set(r.cohorts.map((c) => c.day))];
  const recent = new Set(cohortDays.slice(0, 21));
  const lines = r.cohorts.filter((c) => recent.has(c.day) && c.size >= 3);
  return (
    <section className="card space-y-3 p-4" data-testid="retention">
      <div>
        <h2 className="text-[22px]">Retention curves</h2>
        <p className="text-[12px] text-zinc-500">
          Each line is the people whose first day on crowdpick was the same day: the share who used it again 1, 2, 3… days later. Pink = creators (posted a battle or asked
          Pickbot, ever), lavender = signed up (made an account), blue = everyone else (neither; every other visitor, bounced ones too). Someone who posted and
          signed up is in both the pink and the lavender lines. Thin = one starting day (3+ people), thick = the average. Day 0 is 100%.
        </p>
      </div>
      <Legend curves={r.curves} />
      <Chart curves={r.curves} lines={lines} maxN={r.maxN} />
      <CohortTable cohorts={r.cohorts.filter((c) => cohortDays.slice(0, 14).includes(c.day))} maxN={r.maxN} today={r.today} />
      {cohortDays.length > 14 && (
        <ShowMore label={`Older starting days (${cohortDays.length - 14})`}>
          <CohortTable cohorts={r.cohorts.filter((c) => !cohortDays.slice(0, 14).includes(c.day))} maxN={r.maxN} today={r.today} />
        </ShowMore>
      )}
    </section>
  );
}

function Legend({ curves }: { curves: Record<Segment, CurvePoint[]> }) {
  return (
    <div className="flex flex-wrap gap-4 text-[13px]">
      {(Object.keys(SEG) as Segment[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[3px] w-5 rounded-full" style={{ background: SEG[s].color }} aria-hidden />
          {SEG[s].label}
          <span className="text-zinc-500">
            · day 1 {pct(curves[s][1]?.pct ?? null)} · day 7 {pct(curves[s][7]?.pct ?? null)} ({curves[s][0]?.people ?? 0} people)
          </span>
        </span>
      ))}
    </div>
  );
}

function Chart({ curves, lines, maxN }: { curves: Record<Segment, CurvePoint[]>; lines: Cohort[]; maxN: number }) {
  const W = 640;
  const H = 240;
  const L = 40;
  const R = 70;
  const T = 10;
  const B = 26;
  // Day 1 on (day 0 is always 100% and would squash the rest). Scale to the data, in steps of 10%.
  const vals = [
    ...(Object.values(curves).flatMap((c) => c.slice(1).map((p) => p.pct ?? 0)) as number[]),
    ...lines.flatMap((c) => c.active.slice(1).map((v) => (v == null ? 0 : v / c.size))),
  ];
  const top = Math.min(1, Math.max(0.1, Math.ceil(Math.max(0, ...vals) * 10) / 10));
  const x = (n: number) => L + ((n - 1) / (maxN - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const path = (pts: [number, number][]) => pts.map(([n, v], i) => `${i ? "L" : "M"}${x(n).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px]" role="img" aria-label="Retention by days since first use, creators vs everyone else">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-ink/10" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" className="fill-zinc-500 text-[11px]">
              {pct(t)}
            </text>
          </g>
        ))}
        {Array.from({ length: maxN }, (_, i) => i + 1).map((n) => (
          <text key={n} x={x(n)} y={H - 8} textAnchor="middle" className="fill-zinc-500 text-[11px]">
            {n === 1 ? "Day 1" : n}
          </text>
        ))}
        {lines.map((c) => {
          const pts = c.active.flatMap((v, n) => (n >= 1 && v != null ? [[n, v / c.size] as [number, number]] : []));
          if (pts.length < 2) return null;
          return (
            <path key={`${c.day}-${c.segment}`} d={path(pts)} fill="none" stroke={SEG[c.segment].color} strokeWidth={1} strokeOpacity={0.28}>
              <title>{`${SEG[c.segment].label}, started ${shortDay(c.day)} (${c.size} people)`}</title>
            </path>
          );
        })}
        {(() => {
          // End labels: one per line, pushed apart (at least 13px) when lines end at the same spot.
          const ends = (Object.keys(SEG) as Segment[])
            .map((s) => {
              const pts = curves[s].flatMap((p) => (p.n >= 1 && p.pct != null ? [[p.n, p.pct] as [number, number]] : []));
              const last = pts[pts.length - 1];
              return last ? { s, lx: x(last[0]) + 8, ly: y(last[1]) + 4 } : null;
            })
            .filter((e): e is { s: Segment; lx: number; ly: number } => !!e)
            .sort((p, q) => p.ly - q.ly);
          ends.forEach((e, i) => {
            const prev = ends[i - 1];
            if (prev && Math.abs(prev.lx - e.lx) < 60 && e.ly - prev.ly < 13) e.ly = prev.ly + 13;
          });
          return ends.map((e) => (
            <text key={`label-${e.s}`} x={e.lx} y={e.ly} className="fill-zinc-500 text-[11px]">
              {SEG[e.s].label}
            </text>
          ));
        })()}
        {(Object.keys(SEG) as Segment[]).map((s) => {
          const pts = curves[s].flatMap((p) => (p.n >= 1 && p.pct != null ? [[p.n, p.pct] as [number, number]] : []));
          if (!pts.length) return null;
          return (
            <g key={s}>
              <path d={path(pts)} fill="none" stroke={SEG[s].color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {curves[s].map((p) =>
                p.n >= 1 && p.pct != null ? (
                  <circle key={p.n} cx={x(p.n)} cy={y(p.pct)} r={4} fill={SEG[s].color} stroke="var(--color-white)" strokeWidth={2}>
                    <title>{`${SEG[s].label}, day ${p.n}: ${p.retained} of ${p.people} (${pct(p.pct, 1)})`}</title>
                  </circle>
                ) : null,
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function CohortTable({ cohorts, maxN, today }: { cohorts: Cohort[]; maxN: number; today: string }) {
  const days = Array.from({ length: maxN }, (_, i) => i + 1);
  return (
    <Rows
      head={["Started", "People", ...days.map((n) => `D${n}`)]}
      rows={cohorts.map((c) => [
        <span key="s" className="whitespace-nowrap">
          {shortDay(c.day)} <span style={{ color: SEG[c.segment].color }}>●</span> <span className="text-zinc-500">{SEG[c.segment].label}</span>
        </span>,
        c.size,
        ...days.map((n) => {
          const v = c.active[n];
          if (v == null) return "";
          const so = addDays(c.day, n) === today;
          return (
            <span key={n} title={`${v} of ${c.size}${so ? " so far today" : ""}`} className={so ? "text-zinc-400" : v ? "" : "text-zinc-400"}>
              {pct(v / c.size)}
            </span>
          );
        }),
      ])}
    />
  );
}
