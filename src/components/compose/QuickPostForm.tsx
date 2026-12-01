"use client";
import { useEffect, useState } from "react";
/* eslint-disable @next/next/no-img-element */
import { Bell, Check, ImagePlus, Loader2, X } from "lucide-react";
import { api, toast, uploadImage } from "@/lib/client";
import { logEvent } from "@/lib/events";
import { OneTapSignup } from "@/components/auth/OneTapSignup";
import { EMAIL_REQUIRED_HEADLINE } from "@/components/battle/PostGate";

const IDEAS = ["Is it rude to…?", "Should I text him back?", "Which one should I buy?", "Am I wrong for…?"];

/**
 * Very simple "post a question" form (post-to-keep-voting test): the question and two options, nothing else.
 * Signed in: anonymous unless "Show my name". Guests: always anonymous, plus a one-tap 18+ confirmation.
 */
export function QuickPostForm({ signedIn, next, emailed = false, emailRequired = false }: { signedIn: boolean; next: string; emailed?: boolean; emailRequired?: boolean }) {
  const [title, setTitle] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [showName, setShowName] = useState(false);
  // Pre-ticked (Shimon, Nov 30): one less tap; they can untick it.
  const [adult, setAdult] = useState(true);
  const [photoA, setPhotoA] = useState<string | null>(null);
  const [photoB, setPhotoB] = useState<string | null>(null);
  const [uploading, setUploading] = useState<"A" | "B" | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => logEvent("post_gate_form_shown", { signedIn }), [signedIn]);
  useEffect(() => {
    if (done && !signedIn) logEvent("post_notify_shown", { required: emailRequired });
  }, [done, signedIn, emailRequired]);
  // Gate timing × email lock test: a guest in an "email required" group can't leave the done screen without an email.
  const locked = !!done && !signedIn && emailRequired;

  const ready = title.trim().length >= 8 && a.trim() && b.trim() && (signedIn || adult) && !uploading;
  async function addPhoto(side: "A" | "B", file: File | undefined) {
    if (!file) return;
    setUploading(side);
    try {
      const url = await uploadImage(file);
      (side === "A" ? setPhotoA : setPhotoB)(url);
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setUploading(null);
  }
  async function post() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const r = await api<{ slug: string }>("/api/post-gate", {
        body: { title, a, b, showName, adult, ...(photoA ? { imageA: photoA } : {}), ...(photoB ? { imageB: photoB } : {}) },
      });
      setDone(r.slug);
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  }

  if (done)
    return (
      <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col items-center justify-center gap-4 px-6 py-8 text-center" data-testid="quick-post-done">
        <span className="flex size-16 items-center justify-center rounded-full bg-green text-white">
          <Check className="size-8" strokeWidth={3} />
        </span>
        <h1 className="text-[30px] leading-tight">Posted! People are voting on it now.</h1>
        {!locked && <p className="text-[15px] text-ink/70">Keep voting as much as you like.</p>}
        {signedIn ? (
          emailed && (
            <p className="flex items-center gap-1.5 text-[14px] text-ink/70">
              <Bell className="size-4" /> We’ll email you when the results are in.
            </p>
          )
        ) : (
          // Shimon, Dec 1: guests can leave an email to hear back. It's the normal email + code sign-up (just the
          // email); linkDevice() moves their anonymous question onto the account, so the usual "results are in"
          // email reaches them. The question stays anonymous to everyone else.
          <div className="card w-full p-4 text-left" data-testid={locked ? "post-notify-required" : "post-notify"}>
            <OneTapSignup
              next={next}
              soft={!locked}
              emailOnly
              headline={
                locked
                  ? EMAIL_REQUIRED_HEADLINE
                  : { badge: "Don’t miss the verdict", title: "Get an email when the results are in?", sub: "Enter your email and we’ll tell you how people voted. Your question stays anonymous." }
              }
            />
          </div>
        )}
        {/* Email required: no way out but the email box (no Keep voting, no See my question). */}
        {/* Alex, Dec 1: we want the email, so for guests "Keep voting" is a quiet outline with green text, not a big
            lime button that out-shouts "Email me a code". Signed-in people have nothing else to do, so it stays primary. */}
        {!locked && (
          <a
            href={next}
            className={signedIn ? "btn-primary w-full !py-3 text-[16px]" : "btn-outline !border-green/40 !bg-transparent px-6 !py-2 text-[15px] font-semibold !text-green"}
            data-testid="quick-post-keep-voting"
          >
            Keep voting
          </a>
        )}
        {!locked && (
          <a href={`/b/${done}`} className="text-[14px] text-accent">
            See my question
          </a>
        )}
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
        {(
          [
            ["A", a, setA, photoA, setPhotoA, "Yes", "text-a"],
            ["B", b, setB, photoB, setPhotoB, "No", "text-b"],
          ] as const
        ).map(([side, val, setVal, photo, setPhoto, ph, tone]) => (
          <div key={side} className="space-y-1.5">
            <span className={`text-[13px] font-medium ${tone}`}>Option {side}</span>
            <PhotoBox
              side={side}
              photo={photo}
              busy={uploading === side}
              onPick={(f) => addPhoto(side, f)}
              onClear={() => setPhoto(null)}
            />
            <input
              value={val}
              onChange={(e) => setVal(e.target.value.slice(0, 60))}
              placeholder={ph}
              className="input w-full text-[16px]"
              aria-label={`Option ${side}`}
            />
          </div>
        ))}
      </div>
      <p className="-mt-2 text-[12px] text-ink/50">Photos are optional. No faces of kids, please.</p>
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

/** Square tap target: add a photo for this option (optional), or show it with a remove button. */
function PhotoBox({ side, photo, busy, onPick, onClear }: { side: "A" | "B"; photo: string | null; busy: boolean; onPick: (f: File | undefined) => void; onClear: () => void }) {
  if (photo)
    return (
      <div className="relative aspect-square overflow-hidden rounded-[14px]">
        <img src={photo} alt={`Photo for option ${side}`} className="size-full object-cover" />
        <button type="button" aria-label={`Remove photo ${side}`} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white" onClick={onClear}>
          <X className="size-4" />
        </button>
      </div>
    );
  return (
    <label
      className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border-2 border-dashed text-[13px] ${
        side === "A" ? "border-a/40 text-a" : "border-b/40 text-b"
      }`}
    >
      {busy ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" />}
      <span>{busy ? "Uploading…" : "Add photo"}</span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={`Add photo for option ${side}`}
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );
}
