/**
 * Every experiment on one card layout (Alex, Nov 28 2026): who's in it, the arms side by side on the one metric that
 * decides it, lift + p-value, and a badge from `testBadge()` (Too early / "<arm> ahead" / No difference / Off).
 * The top screen's "Live experiments" row and the Experiments tab read the same summaries.
 * To add a test: load its numbers in `loadTests()` and push a `TestSummary` in `summarize()`, with an `about` paragraph
 * in plain English (Alex, Nov 28: "we might forget what we're testing").
 */
import Link from "next/link";
import { gateTestResults } from "@/server/services/gate-test";
import { ARM_LABELS } from "@/server/services/gate-test-rules";
import { aboutStats } from "@/server/services/about-stats";
import { profileBarStats } from "@/server/services/profile-progress";
import { pickbotStats } from "@/server/services/pickbot-stats";
import { winbackStats } from "@/server/services/winback";
import { topicsTestResults } from "@/server/services/topics-test";
import { postGateResults } from "@/server/services/post-gate";
import { gateEmailResults } from "@/server/services/gate-email";
import { firstCardsTest } from "@/server/services/first-cards";
import { GATE_EMAIL_ARMS, GATE_EMAIL_CONTROL, armAfter, armEmailRequired, armLabel, isNoGate, type GateEmailArm, type GateEmailArmStats, type TradeoffRow } from "@/server/services/gate-email-rules";
import { TOPICS_ARM_LABELS } from "@/server/services/topics-test-rules";
import { testBadge, type TestArm, type TestBadge } from "@/server/services/brain-top-rules";
import type { BrainView } from "@/server/services/brain";

export type TestSummary = {
  id: string;
  name: string;
  /** What we're testing and why, in plain English (shown at the top of the card). */
  about: string;
  /** Who is in it, one line. */
  who: string;
  /** The metric that decides it. */
  metric: string;
  fmt: (v: number) => string;
  arms: TestArm[];
  lift: number | null;
  p: number | null;
  badge: TestBadge;
  /** Still collecting (shown in Live experiments on the top screen). */
  live: boolean;
};

export async function loadTests(view: BrainView, days: number) {
  const [gt, ab, pb, pk, wb, tp, pg, ge, fc] = await Promise.all([
    gateTestResults(days),
    aboutStats(view, days),
    profileBarStats(view, days),
    pickbotStats(view, days),
    winbackStats(),
    topicsTestResults(),
    postGateResults(),
    gateEmailResults(),
    firstCardsTest(view),
  ]);
  return { gt, ab, pb, pk, wb, tp, pg, ge, fc, summaries: summarize({ gt, ab, pb, pk, wb, tp, pg, ge, fc }) };
}

type Loaded = {
  gt: Awaited<ReturnType<typeof gateTestResults>>;
  ab: Awaited<ReturnType<typeof aboutStats>>;
  pb: Awaited<ReturnType<typeof profileBarStats>>;
  pk: Awaited<ReturnType<typeof pickbotStats>>;
  wb: Awaited<ReturnType<typeof winbackStats>>;
  tp: Awaited<ReturnType<typeof topicsTestResults>>;
  pg: Awaited<ReturnType<typeof postGateResults>>;
  ge: Awaited<ReturnType<typeof gateEmailResults>>;
  fc: Awaited<ReturnType<typeof firstCardsTest>>;
};

const per = (a: { visitors: number; votes: number }) => (a.visitors ? a.votes / a.visitors : null);
const lift = (base: number | null, test: number | null) => (base == null || test == null || base === 0 ? null : (test - base) / base);
const pct1 = (v: number) => `${(100 * v).toFixed(1)}%`;
const two = (v: number) => v.toFixed(2);

function summarize({ gt, ab, pb, pk, wb, tp, pg, ge, fc }: Loaded): TestSummary[] {
  const out: TestSummary[] = [];
  // First cards (Shimon, Dec 2 2026): engine vs the engagement holdout, new guest browsers since firstCardsFrom.
  const share = (g: { visitors: number; voted: number }) => (g.visitors ? g.voted / g.visitors : null);
  const fArms: TestArm[] = [
    { label: `Old order (${fc.holdoutPct}%)`, people: fc.holdout.visitors, value: share(fc.holdout) },
    { label: "First cards + mix", people: fc.engine.visitors, value: share(fc.engine) },
  ];
  out.push({
    id: "first-cards",
    name: "First cards",
    about:
      "Most new visitors leave without voting once. Now the first 3 battles a brand-new visitor sees (in the Vote deck and in the homepage carousel) are picked at random from the 5 battles new visitors vote on most. After that, real people\u2019s battles are mixed with battles that get votes (about 2 real for every 1), instead of every real battle first. The engagement holdout keeps the old order. Our bet: more new visitors cast their first vote, and votes per visitor go up.",
    who: `New signed-out browsers since ${fc.startedAt ? fc.startedAt.slice(0, 16).replace("T", " ") + " UTC" : "start"}; ${fc.holdoutPct}% keep the old order`,
    metric: "voted at least once",
    fmt: pct1,
    arms: fArms,
    lift: lift(fArms[0].value, fArms[1].value),
    p: fc.p,
    badge: testBadge({ on: fc.on, arms: fArms, p: fc.p }),
    live: fc.on,
  });
  out.push(gateEmailSummary(ge));
  out.push(postGateSummary(pg));
  // Topics test (50/50 on new browsers, deck_topics_v1). Decided on sign-up rate (Alex's hypothesis); votes per
  // visitor and return are in the details and on /admin/topics.
  const tOn = tp.pct > 0 && !!tp.startedAt;
  const tArms: TestArm[] = [
    { label: TOPICS_ARM_LABELS.control, people: tp.total.control.visitors, value: tp.total.control.signupRate },
    { label: TOPICS_ARM_LABELS.topics, people: tp.total.topics.visitors, value: tp.total.topics.signupRate },
  ];
  out.push({
    id: "topics",
    name: "Topics test",
    about:
      "Does letting people pick a topic in the Vote deck keep them around longer? Half of brand-new visitors get the old deck, where every battle is mixed together. The other half get a row of topic chips above the deck (Mix, Couples, Money & jobs, Family, Weddings, Friends, Everyday life, Babies, Investing, Current events), a card after 6 picks asking if they want to get more specific, and a sign-up wall named after their topic (\u201cYou\u2019ve judged 10 Couples battles\u201d). Our bet: choosing a topic holds interest, so people vote more and sign up more. We\u2019re less sure it brings them back the next day. Plan: read it after 4\u20135 days of data.",
    who: `New browsers since ${tp.startedAt ?? "launch"} (no votes, no account), ${tp.pct}% to Topics; the whole test, not the picked window`,
    metric: "sign-up rate",
    fmt: pct1,
    arms: tArms,
    lift: tp.signupLift,
    p: tp.signupP,
    badge: testBadge({ on: tOn, arms: tArms, p: tp.signupP }),
    live: tOn,
  });

  const gOn = gt.pct > 0 && !!gt.startedAt;
  const gArms: TestArm[] = [
    { label: ARM_LABELS.control, people: gt.total.control.visitors, value: gt.total.control.signupRate },
    { label: ARM_LABELS.soft, people: gt.total.soft.visitors, value: gt.total.soft.signupRate },
  ];
  out.push({
    id: "gate",
    name: "Sign-up gate test (A/B)",
    about:
      "When a signed-out visitor uses up their free votes, should we block them until they sign up, or just ask? Group A (control) hits a hard wall: no more votes without an account. Group B gets a sign-up box they can close (\u201cNot now, keep voting\u201d) that comes back every few votes. We\u2019re checking whether the softer ask loses sign-ups, or wins them by letting people get more hooked first.",
    who: `New signed-out browsers, ${gt.pct}% to B`,
    metric: "sign-up rate",
    fmt: pct1,
    arms: gArms,
    lift: gt.signupLift,
    p: gt.signupP,
    // Shimon, Dec 4 2026: A (must sign up) won on sign-ups (1.6% vs 1.0%, p = 0.046); gateTestPct 0 = everyone gets A.
    badge:
      gt.pct <= 0 && gt.total.control.visitors + gt.total.soft.visitors > 0
        ? { label: "Closed \u00b7 A rolled out to everyone", tone: "win" }
        : testBadge({ on: gOn, arms: gArms, p: gt.signupP }),
    live: gOn,
  });

  const aArms: TestArm[] = [
    { label: `No cards (${ab.holdoutPct}%)`, people: ab.arms.holdout.visitors, value: per(ab.arms.holdout) },
    { label: "Sees cards", people: ab.arms.cards.visitors, value: per(ab.arms.cards) },
  ];
  out.push({
    id: "about",
    name: "About-you cards holdout",
    about:
      "The deck mixes in quick about-you questions (sex, age, relationship, kids and so on) between battles. They power \u201cpeople like you\u201d results and the personality map, but they could also annoy people into leaving. A small group never sees them, so we can tell whether the cards cost us votes.",
    who: `${ab.holdoutPct}% of people never see an about-you card`,
    metric: "votes per visitor",
    fmt: two,
    arms: aArms,
    lift: lift(aArms[0].value, aArms[1].value),
    p: ab.holdoutP,
    badge: testBadge({ on: ab.holdoutPct > 0, arms: aArms, p: ab.holdoutP }),
    live: ab.holdoutPct > 0,
  });

  const bArms: TestArm[] = [
    { label: `No bar (${pb.holdoutPct}%)`, people: pb.arms.holdout.visitors, value: per(pb.arms.holdout) },
    { label: "Sees the bar", people: pb.arms.bar.visitors, value: per(pb.arms.bar) },
  ];
  out.push({
    id: "profile-bar",
    name: "Profile bar",
    about:
      "A slim progress bar at the top of the deck counts toward a complete profile (four about-you answers and 30 battles). The idea is that a visible goal keeps people voting. A small group never sees the bar so we can measure whether it really adds votes.",
    who: `${pb.holdoutPct}% of people never see the profile bar`,
    metric: "votes per visitor",
    fmt: two,
    arms: bArms,
    lift: lift(bArms[0].value, bArms[1].value),
    p: pb.p,
    badge: testBadge({ on: pb.holdoutPct > 0, arms: bArms, p: pb.p }),
    live: pb.holdoutPct > 0,
  });

  const kOn = pk.open && pk.holdoutPct > 0;
  const kArms: TestArm[] = [
    { label: `No Pickbot (${pk.holdoutPct}%)`, people: pk.arms.holdout.visitors, value: per(pk.arms.holdout) },
    { label: "Has Pickbot", people: pk.arms.pickbot.visitors, value: per(pk.arms.pickbot) },
  ];
  out.push({
    id: "pickbot",
    name: "Pickbot holdout",
    about:
      "Pickbot is the AI that answers your own questions in the Ask tab. We hold back a small share of signed-in people who never get it, to see whether having Pickbot makes people vote more on the crowd\u2019s battles (or less, because they\u2019re busy chatting).",
    who: `Signed-in accounts; ${pk.holdoutPct}% never get Pickbot`,
    metric: "votes per visitor",
    fmt: two,
    arms: kArms,
    lift: lift(kArms[0].value, kArms[1].value),
    p: pk.holdoutP,
    badge: testBadge({ on: kOn, arms: kArms, p: pk.holdoutP }),
    live: kOn,
  });

  const fair = pk.promo.filter((r) => r.active >= 20);
  const best = [...fair].sort((x, y) => y.asked / y.active - x.asked / x.active)[0];
  out.push({
    id: "pickbot-promo",
    name: "“Ask Pickbot” card position",
    about:
      "A one-time card in the deck invites signed-in people to ask Pickbot a question. Each person gets it at a random spot (after 4, 5, 6, 8, 10, 12, 15 or 20 picks). Too early and it interrupts, too late and people have left, so we\u2019re looking for the spot where the most people go on to ask.",
    who: "Signed-in people who haven’t asked yet; a stable random spot per person",
    metric: "asked Pickbot per active person",
    fmt: pct1,
    arms: pk.promo.map((r) => ({ label: `After ${r.at} picks`, people: r.active, value: r.active ? r.asked / r.active : null })),
    lift: null,
    p: null,
    badge: !pk.promoOn ? { label: "Off", tone: "off" } : best && best.asked > 0 ? { label: `After ${best.at} picks leads`, tone: "flat" } : { label: "Too early", tone: "early" },
    live: pk.promoOn,
  });

  const email = wb.arms.find((r) => r.arm === "email");
  const hold = wb.arms.find((r) => r.arm !== "email");
  const wArms: TestArm[] = [
    { label: `No email (${wb.holdoutPct}%)`, people: hold?.people ?? 0, value: hold?.people ? hold.back3 / hold.people : null },
    { label: "Got the email", people: email?.people ?? 0, value: email?.people ? email.back3 / email.people : null },
  ];
  out.push({
    id: "winback",
    name: "Win-back emails",
    about:
      "When a signed-in person who usually comes back goes quiet for twice their normal gap, we email them three battles picked for them. Some drifting people get no email so we can see whether the email actually brings people back to vote. This stays off until win-back emails are switched on in Config.",
    who: `People drifting away (${wb.lapsingNow} right now); ${wb.holdoutPct}% get no email`,
    metric: "voted within 3 days",
    fmt: pct1,
    arms: wArms,
    lift: lift(wArms[0].value, wArms[1].value),
    p: null,
    badge: wb.enabled ? { label: "Too early", tone: "early" } : { label: "Off", tone: "off" },
    live: wb.enabled,
  });
  return out;
}

/** Candy colours, the same in every theme (bright rule: never dark badges). */
const TONE: Record<TestBadge["tone"], React.CSSProperties> = {
  win: { background: "#8ef0b4", color: "#0d3b22" },
  early: { background: "#ffe27a", color: "#3d2e00" },
  flat: { background: "#9fdcff", color: "#0a3350" },
  off: { background: "#e9e4f5", color: "#4a4560" },
};

export function Badge({ b }: { b: TestBadge }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium" style={TONE[b.tone]}>
      {b.label}
    </span>
  );
}

/** The standard experiment card. `children` = the full detail, behind "Show details". */
export function TestCard({ t, children, open = false, body }: { t: TestSummary; children?: React.ReactNode; open?: boolean; body?: React.ReactNode }) {
  const lead = Math.max(...t.arms.map((a) => a.value ?? 0), 0);
  return (
    <section id={`test-${t.id}`} className="card scroll-mt-16 space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-sans font-medium">{t.name}</h2>
        <Badge b={t.badge} />
      </div>
      <p className="rounded-xl bg-a-soft p-3 text-sm leading-relaxed">
        <span className="font-medium">What we&apos;re testing: </span>
        {t.about}
      </p>
      <p className="text-xs text-zinc-500">
        {t.who}. Decided on <b>{t.metric}</b>.
        {t.lift != null && ` Test arm ${t.lift >= 0 ? "+" : "−"}${Math.abs(Math.round(t.lift * 100))}% vs control.`}
        {t.p != null && ` p = ${t.p < 0.001 ? "<0.001" : t.p.toFixed(3)}${t.p < 0.05 ? " (real difference)" : " (could be chance)"}.`}
        {" "}Too early = under 300 people in an arm or no p-value yet.
      </p>
      {body}
      {!body && t.arms.length > 0 && (
        <div className={`grid gap-2 ${t.arms.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"}`}>
          {t.arms.map((a) => (
            <div key={a.label} className="rounded-xl bg-surface p-3">
              <div className="text-xs text-zinc-500">{a.label}</div>
              <div className="text-xl font-medium tabular-nums">{a.value == null ? "—" : t.fmt(a.value)}</div>
              <div className="mt-1 h-2 rounded-full bg-ink/5">
                <div className="h-2 rounded-full bg-a" style={{ width: `${lead && a.value ? Math.max(3, (100 * a.value) / lead) : 0}%` }} />
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">{a.people.toLocaleString()} people</div>
            </div>
          ))}
        </div>
      )}
      {children && (
        <details className="group" open={open}>
          <summary className="cursor-pointer list-none text-sm text-accent">
            <span className="group-open:hidden">Show details ›</span>
            <span className="hidden group-open:inline">Hide details</span>
          </summary>
          <div className="space-y-2 pt-2">{children}</div>
        </details>
      )}
    </section>
  );
}

/** One row per running test on the top screen; each opens its card on the Experiments tab. */
export function LiveTests({ tests, href }: { tests: TestSummary[]; href: (id: string) => string }) {
  const shown = tests.filter((t) => t.live || t.id === "topics");
  return (
    <section className="card space-y-1 p-4">
      <div className="flex items-baseline gap-2">
        <h2 className="mr-auto font-sans font-medium">Live experiments</h2>
        <Link href={href("")} className="text-xs text-accent">All tests ›</Link>
      </div>
      <ul className="divide-y divide-ink/10">
        {shown.map((t) => (
          <li key={t.id}>
            <Link href={href(t.id)} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm hover:text-accent">
              <span className="font-medium">{t.name}</span>
              <span className="text-xs text-zinc-500">
                {t.arms.length === 2 && t.arms.every((a) => a.value != null)
                  ? `${t.metric}: ${t.fmt(t.arms[0].value!)} → ${t.fmt(t.arms[1].value!)}`
                  : t.metric}
              </span>
              <span className="ml-auto">
                <Badge b={t.badge} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Post a question to keep voting" (Shimon, Nov 30): decided on the share of people who post a question. */
export function postGateSummary(pg: Loaded["pg"]): TestSummary {
  // "Post a question to keep voting" (Shimon, Nov 30): decided on the share of people who post a question.
  const pOn = pg.pct > 0 && !!pg.startedAt;
  const rate = (a: { people: number; postedEver: number }) => (a.people ? a.postedEver / a.people : null);
  const pgArms: TestArm[] = [
    { label: "As is", people: pg.control.people, value: rate(pg.control) },
    { label: `Post to keep voting (after ${pg.after})`, people: pg.post.people, value: rate(pg.post) },
  ];
  return {
    id: "post-gate",
    name: "Post a question to keep voting",
    about: `Does asking people to post a question get us more questions without losing voters? Half of everyone (accounts and signed-out browsers) works as before. The other half get a pop-up they can\u2019t close after their ${pg.after}nd vote: \u201cPost a question to continue voting\u201d. It leads to a very simple form (a question and two answers; guests post anonymously, no account needed) and no more votes go through until they post. Anyone who has posted before is never stopped. We decide on how many people post a question, and watch votes per person, coming back and sign-ups for the cost.`,
    who: `Everyone except admins; ${pg.pct}% to the wall${pg.startedAt ? `, since ${pg.startedAt.slice(0, 16)}` : ""}`,
    metric: "posted a question",
    fmt: pct1,
    arms: pgArms,
    lift: lift(pgArms[0].value, pgArms[1].value),
    p: pg.pPosted,
    // Alex, Dec 1: closed at 100% (rolled out), so it leaves Live experiments and the top of the Brain.
    badge: pg.pct >= 100 ? { label: "Closed · rolled out to everyone", tone: "win" } : testBadge({ on: pOn, arms: pgArms, p: pg.pPosted }),
    live: pOn && pg.pct < 100,
  };
}

/** The per-metric table for the post-gate test (Experiments tab and the top of the Brain). */
export function PostGateDetails({ pg }: { pg: Loaded["pg"] }) {
  const pv = (p: number | null) => (p == null ? "no p yet" : p < 0.05 ? `real difference (p = ${p.toFixed(3)})` : `could be chance (p = ${p.toFixed(2)})`);
  const share = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "\u2014");
  const row = (label: string, f: (a: typeof pg.control) => string, p?: number | null) => [label, f(pg.control), f(pg.post), p === undefined ? "" : pv(p)];
  const rows = [
    row("People", (a) => a.people.toLocaleString()),
    row("Posted a question", (a) => share(a.postedEver, a.people), pg.pPosted),
    row("Saw the wall", (a) => share(a.reachedWall, a.people)),
    row("Posted from the wall (of those who saw it)", (a) => share(a.postedAfter, a.reachedWall)),
    row("Votes per person", (a) => (a.people ? (a.votes / a.people).toFixed(2) : "\u2014"), pg.pVotes),
    row("Came back another day", (a) => share(a.returned, a.people), pg.pReturned),
    row("Signed up", (a) => share(a.signedUp, a.people), pg.pSignedUp),
  ];
  return (
    <>
      <p className="text-xs text-zinc-500">
        {`Groups are saved per person (account, else browser; a guest keeps their group when they sign up). Wall group: after ${pg.after} votes, a pop-up they can't close \u2192 /post/quick; votes are refused until they post (Pickbot's quick battles never are). Past posters are exempt. ${pg.pct}% go to the wall (postGateTestPct in Config; 0 stops it, postGateAfter sets the vote count). Whole test, not the page window.`}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              {["Metric", "As is", "Post to keep voting", "p"].map((h) => (
                <th key={h} className="py-1 pr-3 font-normal">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]} className="border-t border-ink/10">
                {r.map((c, i) => (
                  <td key={i} className={`py-1.5 pr-3 ${i === 0 ? "" : "tabular-nums"} ${i === 3 ? "text-xs text-zinc-500" : ""}`}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const nyStamp = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Gate timing × email lock (Alex + Shimon, Dec 1): six groups, decided on votes per person with questions posted held. */
export function gateEmailSummary(ge: Loaded["ge"]): TestSummary {
  const on = !!ge.startedAt;
  const vpp = (a: GateEmailArmStats) => (a.people ? a.votes / a.people : null);
  const arms: TestArm[] = GATE_EMAIL_ARMS.map((a) => ({ label: armLabel(a), people: ge.arms[a].people, value: vpp(ge.arms[a]) }));
  // The decision rests on the best-looking group against "wall after 2 · email optional" (today's experience).
  const best = GATE_EMAIL_ARMS.filter((a) => a !== GATE_EMAIL_CONTROL).sort((x, y) => (vpp(ge.arms[y]) ?? -1) - (vpp(ge.arms[x]) ?? -1))[0];
  const p = ge.vs[best].pVotes;
  const badge: TestBadge = !ge.startsAt
    ? { label: "Off", tone: "off" }
    : !on
      ? { label: `Starts ${nyStamp(ge.startsAt)} ET`, tone: "off" }
      : testBadge({ on, arms: [arms[0], arms[GATE_EMAIL_ARMS.indexOf(best)]], p }, 100);
  return {
    id: "gate-email",
    name: "Ask gate timing \u00d7 email lock",
    about:
      "\u201cNo question required\u201d (since Dec 5 2026, half of new people): a recreation of Nov 25: no post wall, and the sign-up gate as that day (half the sign-up wall after the free votes, half a closable dialog that lets them keep voting; noGateSoftPct), to weigh the extra votes against the questions the wall gets posted. Underneath, two questions at once, six groups. (1) When should the \u201cPost a question to continue voting\u201d wall show: after 2 votes (as today), 3 or 4? A later wall should get more votes, but might mean fewer questions posted. (2) After a guest posts, should \u201cGet an email when the results are in?\u201d stay optional (as today) or be required, with no way to close it and no more votes until they give an email? Required should get more emails, but some people may leave right there. We want the group that gets more votes and more emails without fewer questions. Only people first seen after the start join, so the day before is a clean baseline.",
    who: on
      ? ge.noGatePct > 0
        ? `New visitors since ${nyStamp(ge.startedAt!)} ET; since Dec 5 2026 ${ge.noGatePct}% of new people go to \u201cNo question required\u201d (gateEmailNoGatePct in Config) and the rest split among the ${ge.requiredOnly ? "three \u201cemail required\u201d wall groups (gateEmailRequiredOnly)" : "six wall groups"}; people already in a group keep it; admins out`
        : ge.requiredOnly
        ? `New visitors since ${nyStamp(ge.startedAt!)} ET; since Dec 4 2026 new people go only to the three \u201cemail required\u201d groups (1/3 each; gateEmailRequiredOnly in Config), the optional groups keep the people already in them; admins out`
        : `New visitors since ${nyStamp(ge.startedAt!)} ET, 1/6 per group; admins out`
      : ge.startsAt
        ? `Starts by itself ${nyStamp(ge.startsAt)} ET (gateEmailTestFrom in Config); nothing changes before then`
        : "Off (gateEmailTestFrom = 0)",
    metric: "votes, battles and sign-ups together (headline number: votes per person)",
    fmt: two,
    arms,
    lift: lift(arms[0].value, vpp(ge.arms[best])),
    p,
    badge,
    live: !!ge.startsAt,
  };
}

/** Every metric for every group, vs "wall after 2 · email optional" and the day before the start. */
export function GateEmailDetails({ ge }: { ge: Loaded["ge"] }) {
  const share = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "\u2014");
  const pTag = (p: number | null) => (p == null ? "" : p < 0.05 ? ` (p ${p.toFixed(3)} \u2713)` : ` (p ${p.toFixed(2)})`);
  const cols: { key: string; label: string; s: GateEmailArmStats; vs?: (typeof ge.vs)[keyof typeof ge.vs] }[] = [
    { key: "baseline", label: "Day before (baseline)", s: ge.baseline },
    ...GATE_EMAIL_ARMS.map((a) => ({ key: a, label: armLabel(a), s: ge.arms[a], vs: ge.vs[a] })),
  ];
  const rows: [string, (c: (typeof cols)[number]) => string][] = [
    ["People (reached voting)", (c) => c.s.people.toLocaleString()],
    ["Visits", (c) => c.s.visits.toLocaleString()],
    ["Votes per person", (c) => (c.s.people ? (c.s.votes / c.s.people).toFixed(2) : "\u2014") + pTag(c.vs?.pVotes ?? null)],
    ["Voted at least once", (c) => share(c.s.voters, c.s.people)],
    ["Votes per voter", (c) => (c.s.voters ? (c.s.votes / c.s.voters).toFixed(2) : "\u2014")],
    ["Saw the post wall", (c) => share(c.s.sawWall, c.s.people)],
    ["Posted a question (ask rate)", (c) => share(c.s.posted, c.s.people) + pTag(c.vs?.pPosted ?? null)],
    ["Battles posted per 100 people", (c) => (c.s.people ? ((100 * c.s.battles) / c.s.people).toFixed(1) : "\u2014")],
    ["Signed up", (c) => share(c.s.signedUp, c.s.people) + pTag(c.vs?.pSignup ?? null)],
    ["Posted, of those who saw the wall", (c) => share(c.s.posted, c.s.sawWall)],
    ["Gave an email", (c) => share(c.s.gaveEmail, c.s.people) + pTag(c.vs?.pEmail ?? null)],
    ["Saw the email box", (c) => share(c.s.sawEmail, c.s.people)],
    ["Left at the email box (no email)", (c) => share(c.s.leftAtEmail, c.s.sawEmail)],
    ["Came back another day", (c) => share(c.s.returned, c.s.people)],
  ];
  const pw = ge.power;
  const daysTxt = (d: number | null) => (d == null ? "not enough data yet" : `about ${d} day${d === 1 ? "" : "s"}`);
  return (
    <>
      <p className="text-xs text-zinc-500">
        {`Each new person (account, else browser; a guest keeps their group on sign-up) gets a group at random (since Dec 5: ${ge.noGatePct}% \u201cNo question required\u201d, the rest among the open wall groups), saved in experiment_assignment (gate_email_v1). Only people first seen from the start join; everyone earlier keeps today's experience. p-values compare each group with "Wall after 2 \u00b7 email optional" (\u2713 = real difference). Baseline = browsers first seen in the 24 hours before the start, counted the same way. Whole test, not the page window.`}
      </p>
      <p className="text-xs text-zinc-500">
        {`How long until we can tell (95% confidence, 80% power, ~${Math.round(ge.perDay)} new people a day; rough, since the groups no longer split evenly): a 25% change in votes per person needs ~${pw.votes.need?.toLocaleString() ?? "?"} people per group, ${daysTxt(pw.votes.days)}; a 50% change in the ask rate (now ${(100 * pw.posted.rate).toFixed(1)}%) needs ~${pw.posted.need?.toLocaleString() ?? "?"} per group, ${daysTxt(pw.posted.days)}; a 50% change in the email rate (now ${(100 * pw.email.rate).toFixed(1)}%) needs ~${pw.email.need?.toLocaleString() ?? "?"} per group, ${daysTxt(pw.email.days)}. Smaller differences take longer.`}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="py-1 pr-3 font-normal">Metric</th>
              {cols.map((c) => (
                <th key={c.key} className="py-1 pr-3 font-normal">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label} className="border-t border-ink/10">
                <td className="py-1.5 pr-3">{label}</td>
                {cols.map((c) => (
                  <td key={c.key} className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                    {f(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const pctTxt = (v: number | null) => (v == null ? "\u2014" : `${(100 * v).toFixed(v < 0.1 ? 1 : 0)}%`);
const delta = (v: number | null) =>
  v == null ? null : (
    <span className={`ml-1 text-[11px] ${v > 0 ? "text-green" : v < 0 ? "text-b" : "text-zinc-500"}`}>
      {v > 0 ? "+" : v < 0 ? "\u2212" : "\u00b1"}
      {Math.abs(Math.round(v * 100))}%
    </span>
  );
const rowLabel = (k: TradeoffRow["key"]) => (k === "baseline" ? "Day before (baseline)" : armLabel(k as GateEmailArm));

/**
 * Votes × battles × sign-ups for every group, side by side (Alex, Dec 2: "whenever we do this analysis I need to
 * understand both votes and sign ups and battles"), plus a chart: across = votes per person, up = battles per 100
 * people, dot size = sign-up rate; blue = email optional, pink = email required; the number = votes before the wall.
 * "Best trade-off" = no other group beats it on all three at once.
 */
export function GateEmailTradeoff({ ge }: { ge: Loaded["ge"] }) {
  const rows = ge.tradeoff;
  const arms = rows.filter((r) => r.key !== "baseline" && r.people > 0);
  const W = 320;
  const H = 200;
  const pad = 34;
  const maxX = Math.max(1, ...rows.map((r) => r.votesPer ?? 0)) * 1.15;
  const maxY = Math.max(1, ...rows.map((r) => r.battlesPer100 ?? 0)) * 1.15;
  const maxS = Math.max(0.01, ...rows.map((r) => r.signupRate ?? 0));
  const x = (v: number) => pad + (v / maxX) * (W - pad - 10);
  const y = (v: number) => H - pad + 6 - (v / maxY) * (H - pad - 10);
  const base = rows.find((r) => r.key === "baseline");
  return (
    <div className="space-y-3" data-testid="gate-email-tradeoff">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              {["Group", "People", "Visits", "Votes / person", "Votes / voter", "Battles / 100 people", "Signed up", ""].map((h) => (
                <th key={h} className="py-1 pr-3 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={`border-t border-ink/10 ${r.key === GATE_EMAIL_CONTROL ? "bg-a-soft" : ""} ${r.key === "baseline" ? "text-zinc-500" : ""}`}>
                <td className="py-1.5 pr-3">
                  {rowLabel(r.key)}
                  {r.key === GATE_EMAIL_CONTROL && <span className="ml-1 text-[11px] text-zinc-500">(control)</span>}
                </td>
                <td className="py-1.5 pr-3 tabular-nums">{r.people.toLocaleString()}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.visits.toLocaleString()}</td>
                <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                  {r.votesPer == null ? "\u2014" : r.votesPer.toFixed(1)}
                  {delta(r.vsControl.votes)}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                  {r.votesPerVoter == null ? "\u2014" : r.votesPerVoter.toFixed(1)}
                  {delta(r.vsControl.voterVotes)}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                  {r.battlesPer100 == null ? "\u2014" : r.battlesPer100.toFixed(1)}
                  {delta(r.vsControl.battles)}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                  {pctTxt(r.signupRate)}
                  {delta(r.vsControl.signups)}
                </td>
                <td className="py-1.5 pr-3">
                  {r.frontier && arms.length > 1 && <span className="rounded-full bg-green-soft px-2 py-0.5 text-[11px] font-medium text-green">Best trade-off</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-md" role="img" aria-label="Votes per person against battles per 100 people; dot size is the sign-up rate">
        <line x1={pad} y1={H - pad + 6} x2={W - 6} y2={H - pad + 6} stroke="currentColor" strokeOpacity={0.2} />
        <line x1={pad} y1={8} x2={pad} y2={H - pad + 6} stroke="currentColor" strokeOpacity={0.2} />
        <text x={(W + pad) / 2} y={H - 4} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.6}>
          Votes per person →
        </text>
        <text x={10} y={(H - pad) / 2} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.6} transform={`rotate(-90 10 ${(H - pad) / 2})`}>
          Battles / 100 people →
        </text>
        {base && base.people > 0 && base.votesPer != null && base.battlesPer100 != null && (
          <g>
            <circle cx={x(base.votesPer)} cy={y(base.battlesPer100)} r={4 + 10 * Math.sqrt((base.signupRate ?? 0) / maxS)} fill="none" stroke="currentColor" strokeOpacity={0.4} strokeDasharray="3 2" />
            <text x={x(base.votesPer)} y={y(base.battlesPer100) - 14} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.6}>
              day before
            </text>
          </g>
        )}
        {arms.map((r) => {
          const a = r.key as GateEmailArm;
          const cx = x(r.votesPer ?? 0);
          const cy = y(r.battlesPer100 ?? 0);
          const rad = 4 + 10 * Math.sqrt((r.signupRate ?? 0) / maxS);
          return (
            <g key={a}>
              <circle cx={cx} cy={cy} r={rad} fill={isNoGate(a) ? "#ffd84d" : armEmailRequired(a) ? "#ff5fa2" : "#3fb6ff"} fillOpacity={0.85} stroke={r.frontier ? "#1aa64b" : "white"} strokeWidth={r.frontier ? 2.5 : 1} />
              <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#14112a">
                {isNoGate(a) ? "\u221e" : armAfter(a)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-xs text-zinc-500">
        Who is in a group: new people who reached voting (voted, opened the Vote page or the quick post form), not everyone who landed on the site, so these numbers run higher than Day by day, which counts every visitor that day (homepage bouncers too) and only that day’s votes. Here votes and visits are every one since they joined, over all days. Each group: people and their visits; votes per person (all votes ÷ everyone in the group, voted or not) and votes per voter (÷ only those who voted at least once, so it shows how much voters vote, apart from how many visitors start); battles posted per 100 people and the share who signed up, with the change against the control group (wall after 2 · email optional). In the chart, further right = more votes, higher = more battles, bigger dot = more sign-ups; blue = email optional, pink = email required, yellow ∞ = no question required; the number is how many votes before the wall. A green ring / &ldquo;Best trade-off&rdquo; = no other group beats it on votes, battles and sign-ups all at once. With few people per group these move a lot; p-values are under Show details.
      </p>
    </div>
  );
}
