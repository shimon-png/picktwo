"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, toast } from "@/lib/client";
import { PRIORITY_LABEL, type FixPriority, type IssueExplanation } from "@/lib/error-rules";
import type { IssueRow } from "@/server/services/health";
import { IssueStatus } from "./IssueStatus";

const TONE: Record<FixPriority, string> = {
  now: "bg-pink text-white",
  soon: "bg-amber-soft text-amber-700",
  later: "bg-teal-soft text-teal",
  not_a_bug: "bg-green-soft text-green",
};

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export function PriorityBadge({ p }: { p: FixPriority | null | undefined }) {
  if (!p) return <span className="rounded-full border border-dashed border-ink/20 px-2 py-0.5 text-[10px] text-ink/50">Not explained yet</span>;
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${TONE[p]}`}>{PRIORITY_LABEL[p]}</span>;
}

/** Status shown on the collapsed card (Alex, Dec 1 2026: a Fixed problem lights up green and just says Fixed). */
export function StatusBadge({ status }: { status: string }) {
  if (status === "FIXED") return <span className="whitespace-nowrap rounded-full bg-green px-2.5 py-0.5 text-[11px] font-bold text-white">✓ Fixed</span>;
  if (status === "LOOKING") return <span className="whitespace-nowrap rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-semibold text-amber-700">Looking into it</span>;
  if (status === "IGNORE") return <span className="whitespace-nowrap rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">Ignored</span>;
  return null;
}

/**
 * One problem on the Health tab (Alex, Dec 1 2026): tap to expand the explanation (what it is, why, how to fix it,
 * who it hits) with its priority. Explains itself on first open when nothing is saved yet.
 */
export function IssueCard({ issue, aiReady }: { issue: IssueRow; aiReady: boolean }) {
  const [open, setOpen] = useState(false);
  const [ex, setEx] = useState<IssueExplanation | null>(issue.explain);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(issue.status);
  const router = useRouter();
  const fixed = status === "FIXED";

  async function explain(refresh = false) {
    setBusy(true);
    try {
      const r = await api<{ explain: IssueExplanation | null }>("/api/admin/health/explain", { body: { fingerprint: issue.fingerprint, refresh } });
      if (r.explain) setEx(r.explain);
      else if (aiReady) toast("Couldn't explain this one right now. Try again in a minute.");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`rounded-2xl border bg-white ${fixed ? "border-green/50" : open ? "border-ink/15 shadow-card" : "border-ink/5"}`}>
      <button
        type="button"
        className="flex w-full items-start gap-3 p-3 text-left"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !ex && !busy) void explain();
        }}
      >
        <span className={`mt-0.5 text-xs text-ink/40 transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            {!fixed && <PriorityBadge p={ex?.priority} />}
            <span className="text-[11px] text-zinc-500">
              {issue.source === "server" ? "Server" : "Browser"} · {issue.path || "—"} · last {ago(issue.lastSeen)}
            </span>
          </span>
          <span className={`block break-words text-sm font-medium ${fixed ? "text-ink/60" : ""}`}>{issue.title}</span>
          {ex && !open && <span className="block text-xs text-zinc-600">{ex.what}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-lg font-semibold leading-none">{issue.people24h}</span>
          <span className="block text-[10px] text-zinc-500">people 24h</span>
          <span className="block text-[10px] text-zinc-500">{issue.count} all time</span>
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-ink/5 px-4 pb-4 pt-3 text-sm">
          {ex ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Part title="What it is" text={ex.what} />
              <Part title="Who it hits" text={ex.impact} />
              <Part title="Why it happens" text={ex.cause} />
              <Part title="How to fix it" text={ex.fix} />
            </div>
          ) : busy ? (
            <p className="animate-pulse text-zinc-500">Working out what this is and how to fix it…</p>
          ) : (
            <p className="text-zinc-500">{aiReady ? "No explanation yet." : "AI explanations need ANTHROPIC_API_KEY in Vercel."}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <IssueStatus fingerprint={issue.fingerprint} status={status} onChange={setStatus} />
            <Link href={`/admin/health?issue=${issue.fingerprint}`} scroll={false} className="chip !py-0.5 text-xs">Every time it happened</Link>
            {aiReady && (
              <button type="button" disabled={busy} onClick={() => explain(true)} className="chip !py-0.5 text-xs disabled:opacity-50">
                {busy ? "Explaining…" : ex ? "Ask AI again" : "Explain with AI"}
              </button>
            )}
            {ex && <span className="text-[10px] text-zinc-400">{ex.by === "rule" ? "Known problem" : "AI"} · {ago(ex.at)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function Part({ title, text }: { title: string; text: string }) {
  return (
    <div className="space-y-0.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title}</div>
      <p className="whitespace-pre-line leading-snug">{text}</p>
    </div>
  );
}

/** "Explain all": asks for every open problem that has no explanation yet. */
export function ExplainAll({ missing }: { missing: number }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  if (!missing) return null;
  return (
    <button
      type="button"
      disabled={busy}
      className="btn-cta !py-1.5 text-sm disabled:opacity-60"
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ explained: number }>("/api/admin/health/explain", { body: { all: true } });
          toast(`Explained ${r.explained} problem${r.explained === 1 ? "" : "s"}.`);
          router.refresh();
        } catch (e) {
          toast((e as Error).message, "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Explaining…" : `Explain all ${missing}`}
    </button>
  );
}
