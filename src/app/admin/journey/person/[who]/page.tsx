import Link from "next/link";
import { personJourney } from "@/server/services/signup-journeys";
import { clarityWho } from "@/server/clarity-who";
import { CLARITY_ID } from "@/lib/marketing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Person journey" };

const nyTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One visitor's whole journey, opened from a step on /admin/journey (Alex, Nov 23 2026). No email, ZIP cut to 3 digits. */
export default async function PersonJourneyPage({ params }: { params: Promise<{ who: string }> }) {
  const { who } = await params;
  const j = await personJourney(decodeURIComponent(who));
  if (!j) {
    return (
      <div className="space-y-3">
        <Link href="/admin/journey" className="chip !py-1 text-xs">← Journey</Link>
        <p className="text-sm text-zinc-500">Not found (or an admin account, which is left out).</p>
      </div>
    );
  }
  const facts: [string, string | number][] = [
    ["Source", `${j.sourceLabel}${j.sourceTag ? ` · ${j.sourceTag}` : ""}`],
    ["Profile", [j.sex, j.ageRange, j.zip3 && `ZIP ${j.zip3}xx`].filter(Boolean).join(" · ") || (j.guest ? "Guest (no account)" : "—")],
    ["Signed up", j.signedUpAt ? nyTime(j.signedUpAt) : "No"],
    j.guest ? ["Votes", j.votes.length] : ["Votes before / after sign-up", `${j.votesBefore} / ${j.votesAfter}`],
    ["Days back", j.returnDays],
    ["Posts · follows", `${j.posts} · ${j.follows}`],
    ["Asked Pickbot", j.guest ? "—" : `${j.asks.length} question${j.asks.length === 1 ? "" : "s"} · ${j.asks.reduce((t, a) => t + a.answers, 0)} answers`],
    ["Last seen", j.lastSeen ? nyTime(j.lastSeen) : "—"],
  ];
  // Clarity replays: filter Recordings by custom tag `who` (guests: their device's hash; accounts: user id).
  if (CLARITY_ID) {
    const raw = decodeURIComponent(who);
    facts.push(["Clarity tag who", j.guest ? clarityWho(null, raw) : raw]);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/journey" className="chip !py-1 text-xs">← Journey</Link>
        <h2 className="text-[22px]">{j.handle ? `@${j.handle}` : `Guest ·${decodeURIComponent(who).slice(-5)}`}</h2>
        {j.handle && (
          <Link href={`/u/${j.handle}`} className="text-xs underline">
            Public profile
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k} className="card p-3">
            <div className="text-xs text-zinc-500">{k}</div>
            <div className="text-sm font-medium">{v}</div>
          </div>
        ))}
      </div>
      {!j.guest && (
        <section className="card space-y-2 p-4">
          <h2 className="font-sans font-medium">Pickbot</h2>
          <p className="text-xs text-zinc-500">
            Topics and what happened only. Questions are private to the person, so their words aren&apos;t shown here. Profile cards answered inside
            Pickbot: {j.pickbotCards}.
          </p>
          {j.asks.length === 0 ? (
            <p className="text-sm text-zinc-500">Hasn&apos;t asked Pickbot yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-zinc-500">
                  <th className="py-1 pr-2 font-normal">When</th>
                  <th className="py-1 pr-2 font-normal">Topic</th>
                  <th className="py-1 pr-2 text-right font-normal">Answers</th>
                  <th className="py-1 pr-2 font-normal">Rated</th>
                  <th className="py-1 pr-2 font-normal">Crowd</th>
                  <th className="py-1 pr-2 text-right font-normal">AI cost</th>
                </tr>
              </thead>
              <tbody>
                {j.asks.map((a, i) => (
                  <tr key={i} className="border-t border-ink/10 align-top">
                    <td className="py-1.5 pr-2 text-xs text-zinc-500">{nyTime(a.at)}</td>
                    <td className="py-1.5 pr-2">
                      {a.theme.replaceAll("_", " ")}
                      {a.scope !== "decision" && <span className="text-xs text-zinc-500"> · {a.scope.replace("_", "-")}</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">
                      {a.answers}
                      {a.tailored > 0 && <span className="text-xs text-green"> ({a.tailored} tailored)</span>}
                      {a.followUps > 0 && <span className="text-xs text-zinc-500"> · {a.followUps} follow-up{a.followUps === 1 ? "" : "s"}</span>}
                    </td>
                    <td className="py-1.5 pr-2">{a.rating === "UP" ? "👍" : a.rating === "DOWN" ? "👎" : "—"}</td>
                    <td className="py-1.5 pr-2 text-xs">
                      {a.crowd ? (
                        <Link href={`/b/${a.crowd.slug}`} className="underline-offset-2 hover:underline">
                          {a.crowd.votes} votes{a.crowd.resultsBack ? " · results back" : ""}
                        </Link>
                      ) : (
                        <span className="text-zinc-500">not posted</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 text-right text-xs tabular-nums text-zinc-500">${a.costUsd.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      <section className="card space-y-2 p-4">
        <h2 className="font-sans font-medium">Every vote, in order</h2>
        {j.votes.length === 0 ? (
          <p className="text-sm text-zinc-500">No votes.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {j.votes.map((v, i) => (
              <li key={i} className="flex gap-2 border-t border-ink/10 pt-1">
                <span className="w-28 shrink-0 text-xs text-zinc-500">{nyTime(v.at)}</span>
                {!j.guest && <span className={`w-12 shrink-0 text-xs ${v.after ? "text-green" : "text-zinc-500"}`}>{v.after ? "after" : "before"}</span>}
                <span className="min-w-0 flex-1">
                  <Link href={`/b/${v.slug}`} className="underline-offset-2 hover:underline">
                    {v.title}
                  </Link>{" "}
                  <span className="text-zinc-500">
                    → {v.picked}
                    {v.method ? ` (${v.method})` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
