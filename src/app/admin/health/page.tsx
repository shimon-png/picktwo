import Link from "next/link";
import { byRelease, byScreen, healthTiles, issueDetail, listIssues, recentAlerts, type HealthTile } from "@/server/services/health";
import { adminAlertEmail } from "@/server/services/admin-alerts";
import { pushConfigured } from "@/server/services/push";
import { PushButton } from "@/components/app/PushButton";
import { CLARITY_ID } from "@/lib/marketing";
import { IssueStatus } from "./IssueStatus";

export const dynamic = "force-dynamic";
export const metadata = { title: "Health" };

const nyTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const BADGE: Record<HealthTile["badge"], { label: string; cls: string }> = {
  normal: { label: "Normal", cls: "bg-green-soft text-green" },
  rising: { label: "Rising", cls: "bg-amber-soft text-amber-700" },
  spiking: { label: "Spiking", cls: "bg-pink-soft text-pink" },
};
const KIND: Record<string, string> = { api: "Request refused", crash: "Screen crashed", promise: "Script error", toast: "Error shown", fetch: "Request failed" };
const clarityUrl = (view: "heatmaps" | "recordings" | "dashboard") => `https://clarity.microsoft.com/projects/view/${CLARITY_ID}/${view}`;

/**
 * Health tab (Alex, Nov 30 2026; plan doc "Crowd Pick: error alerts, health tab and heat maps"): what broke, for
 * whom and where, with alerts. Errors come from services/errors.ts; heat maps and replays live in Microsoft Clarity.
 */
export default async function HealthPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filters = { kind: sp.kind, screen: sp.screen, status: sp.status };
  const [tiles, issues, screens, releases, alerts, detail] = await Promise.all([
    healthTiles(),
    listIssues(filters),
    byScreen(),
    byRelease(),
    recentAlerts(),
    sp.issue ? issueDetail(sp.issue) : Promise.resolve(null),
  ]);
  const filtered = !!(sp.kind || sp.screen || sp.status);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px]">Health</h2>
          <p className="text-xs text-zinc-500">Errors people hit, where, and the alerts sent. Today (New York) vs the daily average of the 7 days before.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {CLARITY_ID ? (
            <>
              <a href={clarityUrl("heatmaps")} target="_blank" rel="noreferrer" className="btn-cta !py-1.5 text-sm">See heat maps</a>
              <a href={clarityUrl("recordings")} target="_blank" rel="noreferrer" className="chip">Replays</a>
            </>
          ) : (
            <span className="chip text-xs">Heat maps: add NEXT_PUBLIC_CLARITY_ID</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map((t) => {
          const body = (
            <div className="card h-full space-y-1 p-3">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-zinc-500">{t.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${BADGE[t.badge].cls}`}>{BADGE[t.badge].label}</span>
              </div>
              <div className="text-2xl font-semibold">
                {t.today}
                {t.unit}
              </div>
              <div className="text-[11px] text-zinc-500">
                7-day avg {t.unit ? t.avg7 : t.avg7.toFixed(1)}
                {t.unit}
              </div>
            </div>
          );
          return t.href ? (
            <Link key={t.key} href={t.href}>
              {body}
            </Link>
          ) : (
            <div key={t.key}>{body}</div>
          );
        })}
      </div>

      {detail && (
        <section className="card space-y-3 border-2 border-pink/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-xs text-zinc-500">
                {KIND[detail.issue.kind] ?? detail.issue.kind} · {detail.issue.path || "—"} · {detail.issue.count} times · first {nyTime(detail.issue.firstSeen.toISOString())}
              </div>
              <h3 className="font-sans text-base font-semibold">{detail.issue.title}</h3>
            </div>
            <div className="flex items-center gap-2">
              <IssueStatus fingerprint={detail.issue.fingerprint} status={detail.issue.status} />
              <Link href="/admin/health" className="chip !py-1 text-xs">Close</Link>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:pr-3">
              <thead className="text-left text-xs text-zinc-500">
                <tr><th className="py-1">When</th><th>Who</th><th>Screen</th><th>Field</th><th>Device</th><th>Release</th></tr>
              </thead>
              <tbody>
                {detail.occ.map((o, i) => (
                  <tr key={i} className="border-t border-ink/5 align-top">
                    <td className="py-1 pr-2 whitespace-nowrap">{nyTime(o.at)}</td>
                    <td className="pr-2">
                      {o.who ? (
                        <Link href={`/admin/journey/person/${encodeURIComponent(o.who)}`} className="underline-offset-2 hover:underline">
                          {o.guest ? `Guest ·${o.who.slice(-5)}` : "Account"} · journey
                        </Link>
                      ) : "—"}
                    </td>
                    <td className="pr-2">{o.page ?? "—"}</td>
                    <td className="pr-2">{o.field ?? "—"}</td>
                    <td className="pr-2">{o.device ?? "—"}</td>
                    <td className="pr-2 font-mono text-xs">{o.release ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {detail.occ.find((o) => o.stack) && (
            <details>
              <summary className="cursor-pointer text-xs text-zinc-500">Code trace (latest)</summary>
              <pre className="mt-1 overflow-x-auto rounded-lg bg-surface p-2 text-[11px]">{detail.occ.find((o) => o.stack)?.stack}</pre>
            </details>
          )}
        </section>
      )}

      <section className="card space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[22px]">Top problems</h3>
          <div className="flex flex-wrap gap-1 text-xs">
            {[
              ["All", "/admin/health"],
              ["Requests refused", "/admin/health?kind=api"],
              ["Crashes", "/admin/health?kind=crash"],
              ["Error messages", "/admin/health?kind=toast"],
              ["Failed requests", "/admin/health?kind=fetch"],
              ["Fixed", "/admin/health?status=FIXED"],
              ["Ignored", "/admin/health?status=IGNORE"],
            ].map(([label, href]) => (
              <Link key={href} href={href} className="chip !py-0.5">{label}</Link>
            ))}
          </div>
        </div>
        {issues.length === 0 ? (
          <p className="text-sm text-zinc-500">{filtered ? "Nothing here." : "No errors captured yet. They show up here as soon as someone hits one."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:pr-3">
              <thead className="text-left text-xs text-zinc-500">
                <tr><th className="py-1">Problem</th><th>Screen</th><th className="text-right">People 24h</th><th className="text-right">Times 24h</th><th className="text-right">All time</th><th>Last seen</th><th>Status</th></tr>
              </thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.fingerprint} className="border-t border-ink/5 align-top">
                    <td className="max-w-[28rem] py-1.5 pr-2">
                      <Link href={`/admin/health?issue=${i.fingerprint}`} className="font-medium underline-offset-2 hover:underline">{i.title}</Link>
                      <div className="text-[11px] text-zinc-500">{i.source === "server" ? "Server" : "Browser"} · first {nyTime(i.firstSeen)}</div>
                    </td>
                    <td className="pr-2 text-xs">{i.path || "—"}</td>
                    <td className="pr-2 text-right font-semibold">{i.people24h}</td>
                    <td className="pr-2 text-right">{i.count24h}</td>
                    <td className="pr-2 text-right">{i.count}</td>
                    <td className="pr-2 whitespace-nowrap text-xs">{ago(i.lastSeen)}</td>
                    <td><IssueStatus fingerprint={i.fingerprint} status={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-2 p-4">
          <h3 className="text-[22px]">By screen, last 7 days</h3>
          <p className="text-xs text-zinc-500">The screen people were on. Open its heat map in Clarity to see where they tapped.</p>
          {screens.length === 0 ? (
            <p className="text-sm text-zinc-500">No errors yet.</p>
          ) : (
            <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:pr-3">
              <thead className="text-left text-xs text-zinc-500">
                <tr><th className="py-1">Screen</th><th className="text-right">People</th><th className="text-right">Errors</th><th className="text-right">Messages</th><th className="text-right">Crashes</th></tr>
              </thead>
              <tbody>
                {screens.map((s) => (
                  <tr key={s.screen} className="border-t border-ink/5">
                    <td className="py-1"><Link href={`/admin/health?screen=${encodeURIComponent(s.screen)}`} className="underline-offset-2 hover:underline">{s.screen}</Link></td>
                    <td className="text-right font-semibold">{s.people}</td>
                    <td className="text-right">{s.errors}</td>
                    <td className="text-right">{s.toasts}</td>
                    <td className="text-right">{s.crashes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card space-y-2 p-4">
          <h3 className="text-[22px]">After each release</h3>
          <p className="text-xs text-zinc-500">Errors per deploy (newest first). A jump right after a release points at that release.</p>
          {releases.length === 0 ? (
            <p className="text-sm text-zinc-500">No releases with errors yet.</p>
          ) : (
            <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:pr-3">
              <thead className="text-left text-xs text-zinc-500">
                <tr><th className="py-1">Release</th><th>First error</th><th className="text-right">Errors</th><th className="text-right">People</th><th className="text-right">New problems</th></tr>
              </thead>
              <tbody>
                {releases.map((r) => (
                  <tr key={r.release} className="border-t border-ink/5">
                    <td className="py-1 font-mono text-xs">{r.release}</td>
                    <td className="text-xs">{nyTime(r.first)}</td>
                    <td className="text-right">{r.errors}</td>
                    <td className="text-right">{r.people}</td>
                    <td className="text-right font-semibold">{r.newProblems}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[22px]">Alerts</h3>
          {pushConfigured() ? (
            <PushButton label="Turn on alerts on this device" onText="Alerts are on for this device." />
          ) : (
            <span className="text-xs text-zinc-500">Push needs VAPID keys in Vercel.</span>
          )}
        </div>
        <p className="text-xs text-zinc-500">
          Push to every admin with alerts on: new errors, a Fixed error coming back, 5+ people hitting the same error in 15 min, contact messages, reports, and messages
          sent to you. Email for errors and child-safety reports{adminAlertEmail() ? "" : " (set ADMIN_ALERT_EMAIL to turn on)"}. Comments and the top problems come in a daily email around 9 AM. On iPhone, add crowdpick to the home screen first.
        </p>
        {alerts.length === 0 ? (
          <p className="text-sm text-zinc-500">No alerts sent yet.</p>
        ) : (
          <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:pr-3">
            <thead className="text-left text-xs text-zinc-500">
              <tr><th className="py-1">When</th><th>Type</th><th>Alert</th><th className="text-right">Phones</th><th className="text-right">Email</th></tr>
            </thead>
            <tbody>
              {alerts.map((a, i) => (
                <tr key={i} className="border-t border-ink/5">
                  <td className="py-1 whitespace-nowrap text-xs">{nyTime(a.at)}</td>
                  <td className="text-xs">{a.kind}</td>
                  <td>{a.title}</td>
                  <td className="text-right">{a.pushed}</td>
                  <td className="text-right">{a.emailed ? "Yes" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
