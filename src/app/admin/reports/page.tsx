/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { reviewQueue } from "@/server/services/reports";
import { screeningEnabled, hashMatchEnabled } from "@/server/moderation";
import { ReportActions } from "@/components/admin/AdminActions";
import { timeAgo } from "@/lib/utils";
import { battlePath } from "@/lib/seo";
import { ACCOUNT_LABELS } from "@/lib/report-view";

function OptionLabels({ options }: { options: { side: string; label: string; description: string | null }[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <div key={o.side} className={`rounded-xl px-3 py-2 ${o.side === "A" ? "bg-accent-900" : "bg-b-soft"}`}>
          <div className="text-[11px] font-semibold text-zinc-500">{o.side}</div>
          <div className="font-medium">{o.label}</div>
          {o.description && <div className="text-xs text-zinc-600">{o.description}</div>}
        </div>
      ))}
    </div>
  );
}

export const dynamic = "force-dynamic";

const URGENT = new Set(["csam_hash_match", "minor_safety"]);

export default async function AdminReports() {
  const rows = await reviewQueue();
  return (
    <div className="space-y-3">
      <div className="card space-y-1 p-3 text-[13px] text-zinc-600">
        <p>
          Photo screening: <b className={screeningEnabled() ? "text-green" : "text-b"}>{screeningEnabled() ? "on" : "off (set OPENAI_API_KEY)"}</b> · Known-CSAM hash match:{" "}
          <b className={hashMatchEnabled() ? "text-green" : "text-b"}>{hashMatchEnabled() ? "on" : "off (set PHOTODNA_KEY)"}</b>
        </p>
        <p>
          Photos are blurred until you tap them. If you believe an image shows a child being sexually abused, do not open it again, do not delete it: ban, then report it to{" "}
          <a className="underline" href="https://report.cybertip.org" target="_blank" rel="noreferrer">
            NCMEC’s CyberTipline
          </a>
          .
        </p>
      </div>
      {!rows.length ? (
        <p className="text-zinc-500">Nothing to review 🎉</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const urgent = r.reasons.some((x) => URGENT.has(x));
            return (
              <li key={r.target_type + r.target_id} className={`card space-y-2 p-3 ${urgent ? "border-red-400" : ""}`}>
                <div className="flex justify-between gap-2 text-xs text-zinc-500">
                  <span className={urgent ? "font-medium text-red-600" : ""}>
                    {r.labels.join(" · ")}
                    {r.n > 1 && ` · ${r.n} flags`}
                  </span>
                  <span className="shrink-0">{timeAgo(new Date(r.first_at))}</span>
                </div>
                {r.target_type === "BATTLE" && (
                  <div className="space-y-1.5 text-sm">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Reported battle</div>
                    {r.battle_slug ? (
                      <>
                        <Link className="block font-medium underline" href={battlePath(r.battle_slug, r.battle_title ?? "")}>
                          {r.battle_title}
                        </Link>
                        {r.battle_context && <p className="whitespace-pre-line text-zinc-600">{r.battle_context}</p>}
                        {!r.photos.some((p) => p.url) && <OptionLabels options={r.photos} />}
                        <p className="text-xs text-zinc-500">
                          by @{r.author_handle}
                          {r.battle_anon && " (posted anonymously)"} · {r.battle_status?.toLowerCase()}
                        </p>
                      </>
                    ) : (
                      <p className="text-zinc-500">This battle no longer exists.</p>
                    )}
                  </div>
                )}
                {r.target_type === "REASON" && (
                  <div className="space-y-1 text-sm">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Reported comment</div>
                    {r.reason_text != null ? <p className="rounded-xl bg-surface px-3 py-2">“{r.reason_text}”</p> : <p className="text-zinc-500">This comment no longer exists.</p>}
                    <p className="text-xs text-zinc-500">
                      {r.voter_handle ? `by @${r.voter_handle}` : "by a guest"}
                      {r.reason_battle_slug && (
                        <>
                          {" "}
                          on{" "}
                          <Link className="underline" href={battlePath(r.reason_battle_slug, r.reason_battle_title ?? "")}>
                            {r.reason_battle_title}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                )}
                {r.target_type === "USER" && (
                  <div className="space-y-2 text-sm">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Reported profile</div>
                    {r.user_handle ? (
                      <>
                        <div className="flex items-center gap-3">
                          {r.user_image ? (
                            <details className="group shrink-0">
                              <summary className="list-none cursor-pointer">
                                <img src={r.user_image} alt="Profile photo (tap to view)" className="size-12 rounded-full object-cover blur-md group-open:blur-0" />
                              </summary>
                            </details>
                          ) : (
                            <div className="grid size-12 shrink-0 place-items-center rounded-full bg-violet-soft font-semibold text-violet">{r.user_handle[0]?.toUpperCase()}</div>
                          )}
                          <div className="min-w-0">
                            <Link className="font-medium underline" href={`/u/${r.user_handle}`}>
                              @{r.user_handle}
                            </Link>
                            {r.user_name && r.user_name !== r.user_handle && <span className="text-zinc-600"> · {r.user_name}</span>}
                            <div className="text-xs text-zinc-500">
                              {r.user_battles ?? 0} battle{r.user_battles === 1 ? "" : "s"} posted{r.user_banned && " · already banned"}
                            </div>
                          </div>
                        </div>
                        {r.account && (
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${r.account === "real" ? "bg-[#b8f5d0] text-[#0b3b22]" : "bg-[#ffe27a] text-[#3b2a00]"}`}>
                            {ACCOUNT_LABELS[r.account]}
                          </span>
                        )}
                        {r.user_bio ? <p className="rounded-xl bg-surface px-3 py-2">Bio: “{r.user_bio}”</p> : <p className="text-xs text-zinc-500">No bio.</p>}
                        {r.recent.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-xs text-zinc-500">Latest battles</div>
                            {r.recent.map((b) => (
                              <div key={b.slug} className="rounded-xl bg-surface px-3 py-2">
                                <Link className="font-medium underline" href={battlePath(b.slug, b.title)}>
                                  {b.title}
                                </Link>
                                <div className="text-xs text-zinc-500">
                                  {b.options.join(" vs ")} · {b.status.toLowerCase()}
                                  {b.anon && " · anonymous (others can't see it's theirs)"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        <p className="text-xs">
                          <Link className="underline" href={`/admin/journey/person/${encodeURIComponent(r.target_id)}`}>
                            Open their journey
                          </Link>
                        </p>
                      </>
                    ) : (
                      <p className="text-zinc-500">This account no longer exists.</p>
                    )}
                  </div>
                )}
                {r.photos.some((p) => p.url) && !r.reasons.includes("csam_hash_match") && (
                  <div className="grid grid-cols-2 gap-2">
                    {r.photos.map((p) => (
                      <details key={p.side} className="group relative overflow-hidden rounded-lg bg-zinc-100">
                        <summary className="list-none cursor-pointer">
                          {p.url ? (
                            <img src={p.url} alt={p.label} className="aspect-square w-full object-cover blur-2xl group-open:blur-0" />
                          ) : (
                            <div className="grid aspect-square place-items-center text-xs text-zinc-500">No photo</div>
                          )}
                          <span className="absolute bottom-1 left-1 rounded-full bg-black/50 px-2 py-0.5 text-[11px] text-white">
                            {p.side} · {p.label} <span className="group-open:hidden">· tap to view</span>
                          </span>
                        </summary>
                      </details>
                    ))}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                    {r.reports.length === 1 ? "Who reported it" : `${r.reports.length} reports`}
                  </div>
                  {r.reports.slice(0, 10).map((x, i) => (
                    <div key={i} className="rounded-xl bg-[#ffd6ec] px-3 py-2 text-xs text-[#4a0f2e]">
                      <span className="font-semibold text-[#c2187a]">{x.reason}</span>
                      <span className="text-[#6b3a55]">
                        {" "}
                        · {x.reporter ? `@${x.reporter}` : x.system ? "automatic" : "a guest"} · {timeAgo(new Date(x.at))}
                      </span>
                      <p className="mt-0.5 text-[13px]">{x.details ? `“${x.details}”` : <span className="text-[#8a5a74]">No note added.</span>}</p>
                    </div>
                  ))}
                </div>
                <ReportActions id={r.report_id} targetType={r.target_type} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
