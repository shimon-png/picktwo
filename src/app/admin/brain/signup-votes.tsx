import Link from "next/link";
import type { BrainListKind } from "@/server/services/brain-lists";
import { signupVoteStats } from "@/server/services/signup-votes";
import type { SignupVoteCohort, SignupVotePoint } from "@/server/services/signup-votes-rules";
import { addDays } from "@/server/services/creators-rules";
import type { BrainView } from "@/server/services/brain";
import { Rows, ShowMore } from "./ui";

const per = (v: number, n: number) => (n ? (v / n).toFixed(1) : "—");
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Votes per sign-up per day, cohorted by sign-up day (Shimon, Dec 3 2026). Sits right below Day by day on the Brain
 * top screen. Each row = the people who signed up that New York day; D0…D14 = their votes that many days later ÷ the
 * number of sign-ups (D0 = from the moment they signed up). Before = guest votes before signing up. Grey = so far today.
 */
export async function SignupVotes({ view, listHref }: { view: BrainView; listHref: (kind: BrainListKind, day?: string) => string }) {
  const r = await signupVoteStats(view);
  const recent = r.cohorts.slice(0, 14);
  const older = r.cohorts.slice(14);
  return (
    <section className="card space-y-2 p-4" data-testid="signup-votes">
      <div>
        <h2 className="font-sans font-medium">Votes per sign-up, by sign-up day</h2>
        <p className="text-[12px] text-zinc-500">
          Each row is the people who signed up that day: average votes per person on the day they signed up (D0, from the moment they signed up) and each day after.
          Before = votes they made as a guest before signing up. Total = every vote from sign-up on. Grey = today so far. Average = weighted by sign-ups, finished days only.
        </p>
      </div>
      <CohortTable cohorts={recent} curve={r.curve} maxN={r.maxN} today={r.today} listHref={listHref} />
      {older.length > 0 && (
        <ShowMore label={`Older sign-up days (${older.length})`}>
          <CohortTable cohorts={older} maxN={r.maxN} today={r.today} listHref={listHref} />
        </ShowMore>
      )}
    </section>
  );
}

function CohortTable({ cohorts, curve, maxN, today, listHref }: { cohorts: SignupVoteCohort[]; curve?: SignupVotePoint[]; maxN: number; today: string; listHref: (kind: BrainListKind, day?: string) => string }) {
  const days = Array.from({ length: maxN + 1 }, (_, n) => n);
  const rows: React.ReactNode[][] = cohorts.map((c) => [
    <span key="d" className="whitespace-nowrap">{shortDay(c.day)}</span>,
    <Link key="s" href={listHref("signups", c.day)} className="underline decoration-ink/20 underline-offset-2 hover:decoration-accent">
      {c.size}
    </Link>,
    <span key="b" className="text-zinc-500" title={`${c.before} votes before signing up`}>{per(c.before, c.size)}</span>,
    ...days.map((n) => {
      const v = c.votes[n];
      if (v == null) return "";
      const so = addDays(c.day, n) === today;
      return (
        <span key={n} title={`${v} votes by ${c.size} sign-ups${so ? " so far today" : ""}`} className={so || !v ? "text-zinc-400" : ""}>
          {per(v, c.size)}
        </span>
      );
    }),
    <span key="t" className="font-medium" title={`${c.total} votes`}>{per(c.total, c.size)}</span>,
  ]);
  if (curve && cohorts.length) {
    rows.unshift([
      <span key="a" className="font-medium">Average</span>,
      "",
      "",
      ...days.map((n) => {
        const p = curve[n];
        return (
          <span key={n} className="font-medium" title={p.people ? `${p.votes} votes by ${p.people} sign-ups` : "No finished day yet"}>
            {p.perSignup == null ? "—" : p.perSignup.toFixed(1)}
          </span>
        );
      }),
      "",
    ]);
  }
  return <Rows head={["Signed up", "Sign-ups", "Before", ...days.map((n) => `D${n}`), "Total"]} rows={rows} />;
}
