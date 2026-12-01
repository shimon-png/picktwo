/**
 * Question types of real people's asks (Dec 1 2026, strategy doc "Getting people to ask Crowd Pick their Reddit
 * questions", experiment #1). Pure: turns rows into per-type numbers. Tested in tests/unit/question-types.test.ts.
 */
import { QTYPES, QTYPE_LABELS } from "@/lib/brain-tags";

export type QtypeRow = { qtype: string | null; theme: string | null; recent: boolean; votes: number };

export type QtypeLine = {
  qtype: (typeof QTYPES)[number];
  label: string;
  asks: number;
  share: number;
  recent: number;
  recentShare: number;
  avgVotes: number;
  topThemes: { theme: string; asks: number }[];
};

/** One line per type (most asks first; types with no asks left out), plus asks still waiting for their AI tag. */
export function summarizeQtypes(rows: QtypeRow[]) {
  const tagged = rows.filter((r) => r.qtype && (QTYPES as readonly string[]).includes(r.qtype));
  const total = tagged.length;
  const recentTotal = tagged.filter((r) => r.recent).length;
  const lines: QtypeLine[] = QTYPES.map((q) => {
    const list = tagged.filter((r) => r.qtype === q);
    const recent = list.filter((r) => r.recent).length;
    const themes = new Map<string, number>();
    for (const r of list) themes.set(r.theme ?? "other", (themes.get(r.theme ?? "other") ?? 0) + 1);
    return {
      qtype: q,
      label: QTYPE_LABELS[q],
      asks: list.length,
      share: total ? list.length / total : 0,
      recent,
      recentShare: recentTotal ? recent / recentTotal : 0,
      avgVotes: list.length ? list.reduce((t, r) => t + r.votes, 0) / list.length : 0,
      topThemes: [...themes].map(([theme, asks]) => ({ theme, asks })).sort((a, b) => b.asks - a.asks).slice(0, 3),
    };
  })
    .filter((l) => l.asks > 0)
    .sort((a, b) => b.asks - a.asks);
  return { lines, total, recentTotal, untagged: rows.length - total };
}
