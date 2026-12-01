import Link from "next/link";
import { creatorStats, type CreatorStats } from "@/server/services/creators";
import { questionTypeStats } from "@/server/services/question-types";
import { trend, type GroupSummary } from "@/server/services/creators-rules";
import { Rows, Section, ShowMore, pct, type TabProps } from "../ui";

const fmt = (x: number | null, digits = 1) => (x == null ? "—" : x.toFixed(digits));
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Trend({ now, prev }: { now: number; prev: number }) {
  const t = trend(now, prev);
  const label = { up: "▲ up", down: "▼ down", flat: "flat", new: "new" }[t];
  const tone = t === "up" || t === "new" ? "text-green" : t === "down" ? "text-b" : "text-zinc-500";
  return <span className={tone}>{label}</span>;
}

function Compare({ label, c, o, note }: { label: string; c: React.ReactNode; o: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-lg bg-surface p-2.5">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-xl font-medium">{c}</div>
      <div className="text-xs text-zinc-500">everyone else: {o}</div>
      {note && <div className="mt-0.5 text-[11px] text-zinc-500">{note}</div>}
    </div>
  );
}

const nextDay = (g: GroupSummary) => pct(g.nextDay, g.nextDayEligible);

/**
 * Creators (Alex, Dec 1 2026): people who posted a real battle or asked Pickbot. Alex: "these guys are gonna be
 * kick-starting the ecosystem", so do they come back day after day, vote more or less, and post again?
 */
export async function CreatorsTab({ view }: TabProps) {
  const s = await creatorStats(view);
  const journey = (who: string) => `/admin/journey/person/${encodeURIComponent(who)}`;
  return (
    <>
      <Section
        title="Creators: do people who post come back?"
        note={`A creator = a real person who posted a battle (incl. a guest's anonymous post from the post-to-keep-voting wall) or asked Pickbot. Their start day = the first day they did either. "Everyone else" = people who voted but never posted or asked, started on their first vote day. Whole history from the clean start date (the 24h / 7 / 30 days switch doesn't apply here). Days are New York days.`}
      >
        <CreatorTiles s={s} />
      </Section>

      <Section
        title="Creators, day by day"
        note="Only creators, counted from the day each one became a creator. Active = visited, voted, posted or asked that day. New = their first post or Pickbot question was that day. Pickbot questions leave out follow-ups in the same chat."
      >
        <Rows
          head={["Day", "Active creators", "New creators", "Votes", "Votes per active creator", "Battles posted", "Pickbot questions"]}
          rows={s.days.slice(0, 30).map((d) => [
            d.day,
            d.active,
            d.newCreators,
            d.votes,
            fmt(d.active ? d.votes / d.active : null),
            d.posts,
            d.questions,
          ])}
        />
      </Section>

      <Section
        title={`Creators, one by one (${s.people.length})`}
        note="Most recently active first. Back days = later days they came back. Run = longest streak of days in a row from their start day. Last 7 vs before = their votes in the last 7 days vs the 7 days before. Tap a name for their full journey (Pickbot question text stays private)."
      >
        <CreatorRows rows={s.people.slice(0, 50)} journey={journey} />
        {s.people.length > 50 && (
          <ShowMore label={`Show all ${s.people.length}`}>
            <CreatorRows rows={s.people.slice(50)} journey={journey} />
          </ShowMore>
        )}
      </Section>
      <QuestionTypes view={view} />
    </>
  );
}

/**
 * What kind of questions do people ask? (Dec 1 2026, strategy doc experiment #1.) The crowd should win where the
 * answer IS other people: am I normal, been there, verdicts, taste. "Facts / how-to" is where AI wins.
 */
async function QuestionTypes({ view }: { view: TabProps["view"] }) {
  const q = await questionTypeStats(view);
  return (
    <Section
      title="What kind of questions do people ask?"
      note={`Real people's battles (incl. guests' anonymous posts and Pickbot crowd questions), sorted by the AI's question type. Share = share of all tagged asks since the clean start; Last 7 days = share of this week's asks. Avg votes = real votes each ask got.${q.untagged ? ` ${q.untagged} ask${q.untagged > 1 ? "s are" : " is"} still waiting for the AI tag (it runs hourly).` : ""}`}
    >
      <Rows
        head={["Question type", "Asks", "Share", "Last 7 days", "Avg votes", "Top themes"]}
        rows={q.lines.map((l) => [
          l.label,
          l.asks,
          pct(l.asks, q.total),
          `${l.recent} (${pct(l.recent, q.recentTotal)})`,
          l.avgVotes.toFixed(1),
          <span key="t" className="text-xs text-zinc-500">{l.topThemes.map((t) => `${t.theme.replace(/_/g, " ")} ${t.asks}`).join(" · ")}</span>,
        ])}
      />
    </Section>
  );
}

type Row = Awaited<ReturnType<typeof creatorStats>>["people"][number];

function CreatorRows({ rows, journey }: { rows: Row[]; journey: (who: string) => string }) {
  const howLabel = { posted: "posted", pickbot: "Pickbot", both: "both", voter: "—" } as const;
  return (
    <Rows
      head={["Person", "Started", "How", "Battles", "Pickbot Qs", "Back days", "Next day", "Run", "Votes 1st day", "Votes per day back", "Last 7 vs before", "Last seen"]}
      rows={rows.map((p) => [
        <Link key="p" href={journey(p.who)} className="font-medium hover:text-accent">
          {p.handle ? `@${p.handle}` : `Guest ·${p.who.slice(-4)}`}
          {p.signedUp && <span className="ml-1 text-[11px] text-green">signed up</span>}
        </Link>,
        shortDay(p.startDay),
        howLabel[p.how],
        p.posts,
        p.questions,
        p.backDays,
        p.nextDay == null ? "—" : p.nextDay ? "yes" : "no",
        p.longestRun,
        p.votesStartDay,
        fmt(p.votesPerBackDay),
        <span key="t">
          {p.votesLast7} vs {p.votesPrev7} <Trend now={p.votesLast7} prev={p.votesPrev7} />
        </span>,
        shortDay(p.lastDay),
      ])}
    />
  );
}

/** The headline tiles, shared by the tab and the top of the Brain. */
function CreatorTiles({ s }: { s: CreatorStats }) {
  const c = s.creators;
  const o = s.others;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <div className="rounded-lg bg-surface p-2.5">
        <div className="text-xs text-zinc-500">Creators</div>
        <div className="text-xl font-medium">{c.people}</div>
        <div className="text-xs text-zinc-500">
          posted {s.split.posted} · Pickbot {s.split.pickbot} · both {s.split.both}
        </div>
      </div>
      <Compare label="Came back the next day" c={nextDay(c)} o={nextDay(o)} note={`${c.nextDay} of ${c.nextDayEligible} (people who started today don't count yet)`} />
      <Compare label="Came back on any later day" c={pct(c.cameBack, c.people)} o={pct(o.cameBack, o.people)} />
      <Compare label="Days back after starting (avg)" c={fmt(c.avgBackDays)} o={fmt(o.avgBackDays)} />
      <Compare label="Votes per day when they come back" c={fmt(c.votesPerBackDay)} o={fmt(o.votesPerBackDay)} />
      <Compare
        label="Votes, last 7 days vs 7 before"
        c={
          <>
            {c.votesLast7} <span className="text-sm text-zinc-500">vs {c.votesPrev7}</span> <span className="text-sm"><Trend now={c.votesLast7} prev={c.votesPrev7} /></span>
          </>
        }
        o={`${o.votesLast7} vs ${o.votesPrev7}`}
      />
      <div className="rounded-lg bg-surface p-2.5">
        <div className="text-xs text-zinc-500">Posted again (on another day)</div>
        <div className="text-xl font-medium">{pct(s.postedAgain, s.posters)}</div>
        <div className="text-xs text-zinc-500">
          {s.postedAgain} of {s.posters} who posted
        </div>
      </div>
      <div className="rounded-lg bg-surface p-2.5">
        <div className="text-xs text-zinc-500">Asked Pickbot 2+ questions</div>
        <div className="text-xl font-medium">{pct(s.askedAgain, s.askers)}</div>
        <div className="text-xs text-zinc-500">
          {s.askedAgain} of {s.askers} who asked
        </div>
      </div>
    </div>
  );
}

/**
 * Top of the Brain, "In focus" (Alex, Dec 1 2026: replaces the post-gate test, now closed): not an experiment, just
 * watching whether creators come back and vote more. Tiles + the last 7 days; the full view is the Creators tab.
 */
export async function CreatorsTop({ view, href }: { view: TabProps["view"]; href: string }) {
  const s = await creatorStats(view);
  return (
    <section className="card space-y-2 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="mr-auto font-sans font-medium">Creators: do people who post or ask Pickbot come back and vote more?</h2>
        <Link href={href} className="text-xs text-accent">
          Open Creators ›
        </Link>
      </div>
      <p className="text-xs text-zinc-500">
        Not an experiment, just tracking. A creator posted a battle or asked Pickbot; &ldquo;everyone else&rdquo; only voted. Whole history from the clean start date.
      </p>
      <CreatorTiles s={s} />
      <Rows
        head={["Day", "Active creators", "New creators", "Votes", "Votes per active creator", "Battles posted", "Pickbot questions"]}
        rows={s.days.slice(0, 7).map((d) => [d.day, d.active, d.newCreators, d.votes, fmt(d.active ? d.votes / d.active : null), d.posts, d.questions])}
      />
    </section>
  );
}
