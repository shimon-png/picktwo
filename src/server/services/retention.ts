import type { BrainView } from "./brain";
import { nyDayOf } from "./brain-top-rules";
import { personDayRows } from "./creators";
import { retentionCohorts, retentionCurve } from "./retention-rules";

/** Retention curves for the Brain (Shimon, Dec 1 2026): cohorts by first day used, creators vs everyone else. */
export async function retentionStats(view: BrainView, maxN = 14) {
  const rows = await personDayRows(view);
  const today = nyDayOf(new Date());
  const cohorts = retentionCohorts(rows, today, maxN);
  return {
    today,
    maxN,
    cohorts,
    curves: { creators: retentionCurve(cohorts, "creators", today, maxN), others: retentionCurve(cohorts, "others", today, maxN) },
  };
}
export type RetentionStats = Awaited<ReturnType<typeof retentionStats>>;
