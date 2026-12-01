/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { tasteProfileFor } from "@/server/services/taste-profile";
import { TasteSection } from "@/components/taste/TasteSection";
import { ProfileBar } from "@/components/taste/ProfileBar";
import { PickbotSuggestions, PickbotSuggestionsSkeleton } from "@/components/pickbot/Suggestions";
import { tagVotedBy } from "@/server/services/tagging";
import { Suspense } from "react";
import { after } from "next/server";
import { PickbotMark } from "@/components/pickbot/PickbotMark";
import { answersLeftFor, listThreads, pickbotAccess } from "@/server/services/pickbot";
import { profileProgressFor } from "@/server/services/profile-progress";
import { redirect } from "next/navigation";
import { onboardingUrl, profileIncomplete } from "@/lib/profile";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { Bell, Check, ChevronRight, MessageCircle, Users, Flag, GraduationCap, LifeBuoy, Mail, Lightbulb, MessageSquareText, RefreshCcw, Settings, ThumbsUp, User, Zap } from "lucide-react";
import { getCurrentUser, isAdmin } from "@/server/viewer";
import { unreadContactCount } from "@/server/services/contact";
import { openReportCount } from "@/server/services/reports";
import { db } from "@/server/db";
import { battles, pickbotThreads, pointLedger, votes } from "@/server/db/schema";
import { getEconomy } from "@/server/services/config";
import { battleCards, mineCondition, visibleStatuses, type BattleCard } from "@/server/services/battles";
import { countOpenLoops, countUnreported } from "@/server/services/points";
import { TIER_LABEL, canPostBattle, expertTier, nextTier } from "@/server/services/expertise";
import { ExpertBadge } from "@/components/ui/ExpertBadge";
import { Scores } from "@/components/battle/Scores";
import { RepostButton } from "@/components/battle/RepostButton";
import { unreadCount } from "@/server/services/notifications";
import { unreadMessageCount } from "@/server/services/messages";
import { listFollowers, listFollowing, type PersonRow as Person } from "@/server/services/social";
import { PersonRow } from "@/components/people/PersonRow";
import { ExpandList } from "@/components/ui/ExpandList";
import { pointsTier } from "@/server/services/priority";
import { TONE_CLASSES, type Tone } from "@/lib/constants";
import { TOUR_URL } from "@/lib/tour";
import { cn, pct, timeAgo, timeLeft } from "@/lib/utils";

export const metadata = { title: "You" };
export const dynamic = "force-dynamic";

const LEDGER_LABELS: Record<string, string> = {
  STARTER: "Welcome bonus",
  FIRST_BATTLE: "First battle posted",
  VOTE: "Voted on a battle",
  VOTE_REASON: "Added a reason",
  REASON_HELPFUL: "Your reason was helpful",
  LOOP_CLOSED: "Closed the loop",
  LOOP_CLOSED_FAST: "Closed within 48h",
  OUTCOME_NOTE: "Added an outcome note",
  CALLED_IT: "Called it!",
  INVITE: "Friend joined",
  BOOST: "Boosted a battle",
  DECAY: "Inactivity decay",
  ADMIN_ADJUST: "Adjustment",
};

export default async function YouPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?callbackUrl=/you");
  if (profileIncomplete(user)) redirect(onboardingUrl("/you"));
  const e = await getEconomy();
  const admin = isAdmin(user);
  // Everything below is independent, so it all runs at once (one round of DB trips instead of ~7 in a row).
  const [mine, openLoops, unreported, unread, ledger, followers, following, unreadDms, newMessages, flagged, reasonRows, taste, progress, pickbot] = await Promise.all([
    battleCards(and(mineCondition(user.id), visibleStatuses), 100),
    countOpenLoops(user.id, e),
    countUnreported(user.id),
    unreadCount(user.id),
    db
      .select({
        id: pointLedger.id,
        reason: pointLedger.reason,
        delta: pointLedger.delta,
        createdAt: pointLedger.createdAt,
        slug: battles.slug,
        title: battles.title,
      })
      .from(pointLedger)
      .leftJoin(battles, eq(battles.id, pointLedger.battleId))
      .where(eq(pointLedger.userId, user.id))
      .orderBy(desc(pointLedger.createdAt))
      .limit(15),
    listFollowers(user.id, user.id),
    listFollowing(user.id, user.id),
    unreadMessageCount(user.id),
    admin ? unreadContactCount() : Promise.resolve(0),
    admin ? openReportCount() : Promise.resolve(0),
    // Reason counts per battle of mine, keyed by author so it doesn't wait for the battle list.
    db
      .select({ id: votes.battleId, n: sql<number>`count(*)::int` })
      .from(votes)
      .innerJoin(battles, eq(battles.id, votes.battleId))
      .where(and(mineCondition(user.id), isNotNull(votes.reason)))
      .groupBy(votes.battleId),
    tasteProfileFor({ user, deviceId: null }),
    profileProgressFor({ user, deviceId: null }),
    (async () => {
      if (!(await pickbotAccess(user)).ok) return null;
      const [left, threads, e] = await Promise.all([answersLeftFor(user), listThreads(user, 100), getEconomy()]);
      return { left, threads, free: e.pickbotFreePerDay };
    })().catch(() => null),
  ]);
  // Keep the taste wheel current: tag the battles they voted on that still lack taste tags (once each), after the page is sent.
  after(() => tagVotedBy(user.id).catch(() => 0));
  const reasonCounts = new Map(reasonRows.map((r) => [r.id, r.n]));
  // Pickbot crowd questions are posted under @askedviapickbot: theirs to see here and close the loop on like their own.
  const askedThreads = new Map(
    (
      await db
        .select({ battleId: pickbotThreads.battleId, id: pickbotThreads.id })
        .from(pickbotThreads)
        .where(and(eq(pickbotThreads.userId, user.id), isNotNull(pickbotThreads.battleId)))
    ).map((r) => [r.battleId!, r.id]),
  );
  const tier = expertTier(user.correctPicks, e);
  const next = nextTier(user.correctPicks, e);
  const blocked = !canPostBattle(unreported, e.maxUnreportedBattles);
  const t = pointsTier(user.ppBalance, e.tierHighAt, e.tierTopAt);
  const awaiting = mine.filter((b) => b.status !== "OPEN" && b.status !== "PAUSED" && !b.outcome);
  // Two groups, newest first: Active (still voting, by when posted) and Closed (by when voting ended).
  const live = mine.filter((b) => b.status === "OPEN");
  // Closed: still waiting for your pick first (inbox-style, Alex Nov 28), then by when voting ended.
  const closed = mine
    .filter((b) => b.status !== "OPEN")
    .sort((x, y) => Number(!!x.outcome) - Number(!!y.outcome) || y.deadline.localeCompare(x.deadline));
  const earn: [Tone, React.ComponentType<{ className?: string }>, string, number][] = [
    ["pink", ThumbsUp, "Vote on a battle", e.votePoints],
    ["teal", MessageSquareText, "Add a reason", e.voteReasonBonus],
    ["violet", RefreshCcw, "Close the loop", e.loopClosedPoints],
  ];

  return (
    <div className="space-y-7">
      <header className="flex items-center gap-4 pt-1">
        {user.image ? (
          <img src={user.image} alt="" className="size-16 rounded-full object-cover" />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-a to-b font-display text-[30px] text-white" aria-hidden>
            {(user.name || user.handle || "?")[0]?.toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="flex items-center gap-1.5 text-[32px] leading-none">
            <span className="truncate">{user.name || `@${user.handle}`}</span>
            <ExpertBadge tier={tier} />
          </h1>
          {user.handle && <p className="mt-1.5 text-[13px] text-zinc-500">@{user.handle}</p>}
          <p className="mt-1 text-[13px] text-zinc-500">
            {tier !== "NONE" && `${TIER_LABEL[tier]} · `}
            {user.correctPicks} correct pick{user.correctPicks === 1 ? "" : "s"}
            {next && ` · ${next.needed} more to ${TIER_LABEL[next.tier]}`}
          </p>
        </div>
      </header>

      {pickbot && (
        <section className="space-y-3" data-testid="you-pickbot">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[22px]">
              <PickbotMark className="size-7" /> Pickbot
            </h2>
            {pickbot.threads.length > 0 && (
              <Link href="/ask/questions" className="text-[13px] text-ink/60 underline-offset-2 hover:underline" data-testid="pickbot-archive">
                Archive ({pickbot.threads.length})
              </Link>
            )}
          </div>
          <p className="text-[14px] text-ink/75">Questions people like you are stuck on. Tap one to ask Pickbot.</p>
          <Suspense fallback={<PickbotSuggestionsSkeleton />}>
            <PickbotSuggestions user={user} />
          </Suspense>
          <Link href="/ask?mine=1" className="btn-cta w-full" data-testid="pickbot-ask">
            Ask a question
          </Link>
          {pickbot.left != null && <p className="text-center text-[12px] text-ink/55">Today: {pickbot.left} of {pickbot.free} free answers left</p>}
        </section>
      )}
      {progress && !progress.complete && <ProfileBar p={progress} place="you" />}
      {taste && <TasteSection t={taste} />}

      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[22px]">Your battles</h2>
          <Link href="/post" className="text-[13px] text-accent">
            + New
          </Link>
        </div>
        {blocked && (
          <p className="mb-2.5 rounded-lg bg-b-soft px-3 py-2 text-[13px] text-b">
            Posting is paused: {unreported} finished battles are waiting for you to say what you picked. Each one you close frees up a new post.
          </p>
        )}
        {mine.length === 0 ? (
          <div className="card p-5 text-center">
            <p className="text-sm text-zinc-600">Stuck between two options? Post a battle and get answers in minutes.</p>
            <Link href="/post" className="btn-cta mt-3">
              Post a battle
            </Link>
          </div>
        ) : (
          <ExpandList
            searchPlaceholder="Search your battles"
            className="!space-y-0 divide-y divide-ink/8"
            sections={["Active", "Closed"]}
            items={[...live, ...closed].map((b) => ({
              key: b.id,
              section: b.status === "OPEN" ? "Active" : "Closed",
              text: `${b.title} ${b.context ?? ""} ${b.labelA} ${b.labelB}`,
              node: (
                <BattleRow
                  b={b}
                  reasons={reasonCounts.get(b.id) ?? 0}
                  awaiting={awaiting.includes(b)}
                  loopPoints={e.loopClosedPoints}
                  pickbotThread={askedThreads.get(b.id) ?? null}
                />
              ),
            }))}
          />
        )}
      </section>

      <section className="card px-4 py-5">
        <div className="flex items-baseline gap-2">
          <Zap className="size-6 self-center fill-pp text-pp" aria-hidden />
          <span className="font-display text-[44px] leading-none tabular-nums">{user.ppBalance}</span>
          <span className="text-[15px] text-zinc-600">{t.tier} priority</span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          {(["Normal", "High", "Top"] as const).map((name, i) => (
            <div key={name}>
              <span className="block h-1.5 overflow-hidden rounded-full bg-ink/10" aria-hidden>
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(t.segments[i] * 100)}%` }} />
              </span>
              <span className={cn("mt-1 block text-xs", t.tier === name ? "text-ink" : "text-ink/50")}>{name}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-ink/70">
          {t.next ? `${t.toNext} ⚡ to ${t.next}. ` : "You’re at the top. "}Higher priority = shown to more voters, sooner.
        </p>
        {openLoops > 0 && (
          <p className="mt-2 rounded-lg bg-b-soft px-3 py-2 text-[13px] text-b">
            {openLoops} open loop{openLoops > 1 ? "s" : ""} — your new battles reach fewer voters until you close {openLoops > 1 ? "them" : "it"}.
          </p>
        )}
      </section>

      <PeopleSection title="Followers" people={followers} viewerId={user.id} empty="No followers yet. Share a battle and people can follow you from your name." />
      <PeopleSection title="Following" people={following} viewerId={user.id} empty="You're not following anyone yet. Find people in Discover." />

      <section>
        <h2 className="mb-2 text-[22px]">Recent ⚡</h2>
        {ledger.length === 0 ? (
          <p className="text-sm text-zinc-500">No points yet — start voting!</p>
        ) : (
          <ExpandList
            initial={3}
            searchable={false}
            className="card !space-y-0 divide-y divide-ink/8"
            items={ledger.map((l) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1">
                    {l.title ? (
                      <>
                        <span className="block truncate">{l.title}</span>
                        <span className="text-xs text-zinc-400">
                          {LEDGER_LABELS[l.reason] ?? l.reason} · {timeAgo(l.createdAt)}
                        </span>
                      </>
                    ) : (
                      <>
                        {LEDGER_LABELS[l.reason] ?? l.reason}
                        <span className="ml-2 text-xs text-zinc-400">{timeAgo(l.createdAt)}</span>
                      </>
                    )}
                  </span>
                  <span className={cn("shrink-0 tabular-nums", l.delta > 0 ? "text-green" : "text-b")}>
                    {l.delta > 0 ? "+" : ""}
                    {l.delta}
                  </span>
                  {l.slug && <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden />}
                </>
              );
              return {
                key: l.id,
                text: l.title ?? "",
                node: l.slug ? (
                  <Link href={`/b/${l.slug}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-2.5 text-sm">{body}</div>
                ),
              };
            })}
          />
        )}
      </section>
      <section>
        <h2 className="mb-2.5 text-[22px]">Earn ⚡</h2>
        <ul className="space-y-1.5">
          {earn.map(([tone, Icon, label, n]) => (
            <li key={label} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5", TONE_CLASSES[tone].soft)}>
              <span className={cn("flex size-7 items-center justify-center rounded-md", TONE_CLASSES[tone].solid)}>
                <Icon className="size-4" />
              </span>
              <span className="flex-1 text-sm text-ink">{label}</span>
              <span className="text-sm">+{n}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-zinc-500">
          <Lightbulb className="mt-px size-3.5 shrink-0" aria-hidden /> Bonuses: +{e.loopClosedFastBonus} for closing within {e.loopClosedFastHours}h, +{e.outcomeNotePoints} for an outcome note, +
          {e.ownerHelpfulPoints} when a poster finds your reason helpful, +{e.calledItPoints} when you called it.
        </p>
      </section>

      <section className="card divide-y divide-ink/8 overflow-hidden !bg-white shadow-ring">
        {(
          [
            ["/activity", Bell, "Activity", unread],
            ["/messages", MessageCircle, "Messages", unreadDms],
            ["/people-like-you", Users, "People who vote like you", 0],
            [`/u/${user.handle}`, User, "Public profile", 0],
            ["/settings", Settings, "Settings", 0],
            [TOUR_URL, GraduationCap, "Tutorial", 0],
            ["/contact", LifeBuoy, "Contact us & feedback", 0],
            ...(admin ? ([["/admin/messages", Mail, "Admin · contact messages", newMessages]] as const) : []),
            ...(admin ? ([["/admin/reports", Flag, "Admin · flagged photos", flagged]] as const) : []),
          ] as const
        ).map(([href, Icon, label, badge]) => (
          <Link key={href} href={href} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-surface">
            <Icon className="size-4 text-zinc-500" aria-hidden />
            <span className="flex-1">{label}</span>
            {badge > 0 && <span className="rounded-full bg-b px-1.5 text-[11px] text-white">{badge}</span>}
            <ChevronRight className="size-4 text-zinc-400" aria-hidden />
          </Link>
        ))}
      </section>

    </div>
  );
}

function Thumb({ img, label, side }: { img: string | null; label: string; side: "A" | "B" }) {
  return (
    <span className={cn("relative block size-9 shrink-0 overflow-hidden rounded-md", side === "A" ? "opt-light-a" : "opt-light-b")}>
      {img ? (
        <img src={img} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <span className={cn("flex size-full items-center justify-center text-[11px]")}>{label.slice(0, 2)}</span>
      )}
    </span>
  );
}

function BattleRow({
  b,
  reasons,
  awaiting,
  loopPoints,
  pickbotThread,
}: {
  b: BattleCard;
  reasons: number;
  awaiting: boolean;
  loopPoints: number;
  /** Set for a Pickbot crowd question this person asked (posted anonymously as "Asked via Pickbot"). */
  pickbotThread: string | null;
}) {
  const votes = b.votesA + b.votesB;
  const picked = b.outcome ? (b.outcome.chosen === "A" ? b.labelA : b.outcome.chosen === "B" ? b.labelB : "neither") : null;
  const status = b.status === "PAUSED"
    ? "Paused · not enough content, tap to relaunch"
    : picked
    ? `Loop closed · picked ${picked}`
    : awaiting
      ? "Waiting for your pick · close the loop"
      : `Live · ${votes} vote${votes === 1 ? "" : "s"} · ${reasons} reason${reasons === 1 ? "" : "s"} · ${timeLeft(b.deadline)}`;
  return (
    <div className="flex items-center gap-2">
      <Link href={awaiting ? `/b/${b.slug}/report` : `/b/${b.slug}`} className="flex min-w-0 flex-1 items-center gap-3 py-3">
        <span className="flex gap-1">
          <Thumb img={b.imageA} label={b.labelA} side="A" />
          <Thumb img={b.imageB} label={b.labelB} side="B" />
        </span>
        <span className="min-w-0 flex-1">
          {/* Inbox-style cue (Alex, Nov 28): waiting for your pick = bold + pink dot; reported = plain with a check. */}
          <span className={cn("flex items-center gap-1.5 text-sm", awaiting && "font-semibold")}>
            {awaiting && <span className="size-2 shrink-0 rounded-full bg-pink" aria-label="Waiting for your pick" />}
            <span className="truncate">{b.title}</span>
          </span>
          {pickbotThread && (
            <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-violet-soft px-2 py-0.5 text-[11px] text-violet" title="Others see it as “Asked via Pickbot”">
              <PickbotMark className="size-3" /> Asked via Pickbot · anonymous to others
            </span>
          )}
          {!pickbotThread && b.anon && (
            <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-violet-soft px-2 py-0.5 text-[11px] text-violet" title="Others see it as “Anonymous”">
              Posted anonymously · only you know it&rsquo;s yours
            </span>
          )}
          <span className={cn("flex items-center gap-1 truncate text-xs", awaiting ? "font-medium text-pink" : "text-zinc-500")}>
            {picked && <Check className="size-3.5 shrink-0 text-ok" aria-hidden />}
            <span className="truncate">{status}</span>
          </span>
          {votes > 0 && (
            <span className="mt-0.5 block text-xs text-zinc-500">
              <Scores compact everyone={pct(b.votesA, b.votesB)} experts={b.expert} labelA={b.labelA} labelB={b.labelB} />
            </span>
          )}
        </span>
        {awaiting && <span className="tag shrink-0 bg-accent-900 text-accent">+{loopPoints} ⚡</span>}
      </Link>
      {b.status === "CLOSED" && !pickbotThread && <RepostButton slug={b.slug} />}
    </div>
  );
}

function PeopleSection({ title, people, viewerId, empty }: { title: string; people: Person[]; viewerId: string; empty: string }) {
  return (
    <section>
      <h2 className="mb-2.5 text-[22px]">
        {title} <span className="font-sans text-sm text-zinc-500">{people.length}</span>
      </h2>
      <ExpandList
        searchPlaceholder={`Search ${title.toLowerCase()}`}
        empty={
          <p className="text-sm text-zinc-500">
            {empty}
            {title === "Following" && (
              <>
                {" "}
                <Link href="/discover" className="text-accent">
                  Discover
                </Link>
              </>
            )}
          </p>
        }
        items={people.map((p) => ({ key: p.id, text: `${p.name ?? ""} ${p.handle}`, node: <PersonRow p={p} viewerId={viewerId} /> }))}
      />
    </section>
  );
}
