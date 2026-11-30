"use client";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { api, toast } from "@/lib/client";
import { logEvent } from "@/lib/events";

const IDEAS = ["Is it rude to…?", "Should I text him back?", "Which one should I buy?", "Am I wrong for…?"];

/**
 * Very simple "post a question" form (post-to-keep-voting test): the question and two options, nothing else.
 * Signed in: anonymous unless "Show my name". Guests: always anonymous, plus a one-tap 18+ confirmation.
 */
export function QuickPostForm({ signedIn, next }: { signedIn: boolean; next: string }) {
  const [title, setTitle] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [showName, setShowName] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => logEvent("post_gate_form_shown", { signedIn }), [signedIn]);

  const ready = title.trim().length >= 8 && a.trim() && b.trim() && (signedIn || adult);
  async function post() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const r = await api<{ slug: string }>("/api/post-gate", { body: { title, a, b, showName, adult } });
      setDone(r.slug);
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  }

  if (done)
    return (
      <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center" data-testid="quick-post-done">
        <span className="flex size-16 items-center justify-center rounded-full bg-green text-white">
          <Check className="size-8" strokeWidth={3} />
        </span>
        <h1 className="text-[30px] leading-tight">Posted! People are voting on it now.</h1>
        <p className="text-[15px] text-ink/70">Keep voting as much as you like.</p>
        <a href={next} className="btn-primary w-full !py-3 text-[16px]">
          Keep voting
        </a>
        <a href={`/b/${done}`} className="text-[14px] text-accent">
          See my question
        </a>
      </div>
    );

  return (
    <div className="mx-auto max-w-md space-y-5 px-1 pb-10 pt-6" data-testid="quick-post">
      <div>
        <h1 className="text-[30px] leading-tight">Post a question</h1>
        <p className="mt-1 text-[15px] text-ink/70">Ask the crowd anything with two answers. Then keep voting.</p>
      </div>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">Your question</span>
        <textarea
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 160))}
          rows={3}
          placeholder="My boyfriend wants to split everything 50/50. Fair?"
          className="input w-full resize-none text-[16px]"
          aria-label="Your question"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {IDEAS.map((x) => (
          <button key={x} type="button" className="chip !py-1 text-[12px]" onClick={() => setTitle(x)}>
            {x}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1.5">
          <span className="text-[13px] font-medium text-a">Option A</span>
          <input value={a} onChange={(e) => setA(e.target.value.slice(0, 60))} placeholder="Yes" className="input w-full text-[16px]" aria-label="Option A" />
        </label>
        <label className="space-y-1.5">
          <span className="text-[13px] font-medium text-b">Option B</span>
          <input value={b} onChange={(e) => setB(e.target.value.slice(0, 60))} placeholder="No" className="input w-full text-[16px]" aria-label="Option B" />
        </label>
      </div>
      {signedIn ? (
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> Show my name (otherwise it’s anonymous)
        </label>
      ) : (
        <>
          <p className="text-[13px] text-ink/60">Posted anonymously. No account needed.</p>
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I’m 18 or older
          </label>
        </>
      )}
      <button type="button" className="btn-primary w-full !py-3 text-[16px]" disabled={!ready || busy} onClick={post}>
        {busy ? <Loader2 className="mx-auto size-5 animate-spin" /> : "Post and keep voting"}
      </button>
    </div>
  );
}
