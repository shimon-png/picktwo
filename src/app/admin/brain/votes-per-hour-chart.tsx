"use client";
import { useState } from "react";
import type { DayLine } from "@/server/services/votes-per-hour-rules";

const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const num = (v: number | null) => (v == null ? "—" : v >= 10 ? v.toFixed(0) : v.toFixed(1));

/**
 * Votes per hour since posting, one line per posting day (newest strongest). Per hour or running total; 24 / 48 / 72
 * hours. Hover a line or a legend day to pick it out; the tooltip shows that day's number and how many battles count.
 */
export function VotesPerHourChart({ lines, maxHours }: { lines: DayLine[]; maxHours: number }) {
  const [mode, setMode] = useState<"hour" | "cum">("hour");
  const [range, setRange] = useState(Math.min(48, maxHours));
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<{ day: string; h: number } | null>(null);
  const W = 720, H = 260, L = 44, R = 16, T = 12, B = 28;
  const val = (p: DayLine["points"][number]) => (mode === "hour" ? p.avg : p.cum);
  const shown = lines.filter((l) => l.points.slice(0, range).some((p) => val(p) != null));
  const hi = Math.max(1, ...shown.flatMap((l) => l.points.slice(0, range).map((p) => val(p) ?? 0)));
  const x = (h: number) => L + (h / Math.max(1, range - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / hi) * (H - T - B);
  const path = (l: DayLine) => {
    let d = "";
    l.points.slice(0, range).forEach((p, i, arr) => {
      const v = val(p);
      if (v == null) return;
      d += `${d && val(arr[i - 1]) != null ? "L" : "M"}${x(p.h).toFixed(1)} ${y(v).toFixed(1)}`;
    });
    return d;
  };
  // Newest day = full strength, oldest faint (one hue, recency by opacity).
  const strength = (i: number) => (shown.length <= 1 ? 1 : 1 - (0.75 * i) / (shown.length - 1));
  const ticks = [0, hi / 2, hi];
  const hourTicks = range <= 24 ? [0, 6, 12, 18, 23] : range <= 48 ? [0, 12, 24, 36, 47] : [0, 12, 24, 48, 71];
  const hp = hover ? shown.find((l) => l.day === hover.day)?.points[hover.h] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ["hour", "Votes in each hour"],
            ["cum", "Running total"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={`chip !py-1 text-xs ${mode === k ? "chip-on" : ""}`} aria-pressed={mode === k}>
            {l}
          </button>
        ))}
        <span className="mx-1 text-zinc-500">·</span>
        {[24, 48, 72].filter((r) => r <= maxHours).map((r) => (
          <button key={r} type="button" onClick={() => setRange(r)} className={`chip !py-1 text-xs ${range === r ? "chip-on" : ""}`} aria-pressed={range === r}>
            {r}h
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="flex h-[200px] items-center text-sm text-zinc-500">No real people&apos;s battles in this window yet.</p>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Average votes per battle by hours since posting, one line per posting day" onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-ink/10" />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" className="fill-zinc-500 text-[11px]">
                  {num(t)}
                </text>
              </g>
            ))}
            {hourTicks.map((h) => (
              <text key={h} x={x(h)} y={H - 8} textAnchor="middle" className="fill-zinc-500 text-[11px]">
                {`${h}h`}
              </text>
            ))}
            {shown.map((l, i) => {
              const on = !focus || focus === l.day;
              return (
                <path
                  key={l.day}
                  d={path(l)}
                  fill="none"
                  stroke="var(--color-a)"
                  strokeWidth={focus === l.day ? 3 : 2}
                  strokeOpacity={on ? strength(i) : 0.08}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  onMouseEnter={() => setFocus(l.day)}
                  onMouseLeave={() => setFocus(null)}
                />
              );
            })}
            {/* Hover targets per hour for the focused (or newest) line. */}
            {(() => {
              const l = shown.find((s) => s.day === (focus ?? shown[0].day));
              if (!l) return null;
              return l.points.slice(0, range).map((p) => {
                const v = val(p);
                if (v == null) return null;
                const on = hover?.day === l.day && hover.h === p.h;
                return (
                  <g key={p.h} onMouseEnter={() => setHover({ day: l.day, h: p.h })} onClick={() => setHover({ day: l.day, h: p.h })}>
                    <rect x={x(p.h) - (W - L - R) / range / 2} y={T} width={(W - L - R) / range} height={H - T - B} fill="transparent" />
                    {on && <circle cx={x(p.h)} cy={y(v)} r={5} fill="var(--color-a)" stroke="var(--color-white)" strokeWidth={2} />}
                  </g>
                );
              });
            })()}
          </svg>
          {hover && hp && (
            <div className="pointer-events-none absolute right-2 top-2 rounded-lg bg-surface px-3 py-2 text-xs shadow-soft">
              <div className="font-medium text-ink">
                Posted {fmtDay(hover.day)} · hour {hover.h}
              </div>
              <div className="text-zinc-500">
                {mode === "hour" ? `${num(hp.avg)} votes in that hour` : `${num(hp.cum)} votes by then`} · average of {hp.battles} battle{hp.battles === 1 ? "" : "s"}
              </div>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5" aria-label="Posting days">
        {shown.map((l, i) => (
          <button
            key={l.day}
            type="button"
            onMouseEnter={() => setFocus(l.day)}
            onMouseLeave={() => setFocus(null)}
            onClick={() => setFocus(focus === l.day ? null : l.day)}
            className={`chip !py-0.5 text-[11px] ${focus === l.day ? "chip-on" : ""}`}
          >
            <span className="mr-1 inline-block h-[3px] w-3 rounded-full align-middle" style={{ background: "var(--color-a)", opacity: strength(i) }} aria-hidden />
            {fmtDay(l.day)} · {l.battles}
          </button>
        ))}
      </div>
    </div>
  );
}
