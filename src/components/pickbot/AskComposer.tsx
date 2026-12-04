"use client";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, ImagePlus, Loader2, Users, X } from "lucide-react";
import { api, toast, uploadImage } from "@/lib/client";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  { emoji: "👗", q: "Which dress for a winter wedding?" },
  { emoji: "💬", q: "Should I text him back?" },
  { emoji: "🏠", q: "Rent this one or keep looking?" },
  { emoji: "🎁", q: "Gift for my mom under $50" },
];

/**
 * The Pickbot text box: words, up to 4 photos. New question (no `threadId`) → opens the thread; follow-up → `onSent`.
 * `dock` pins it to the bottom of the screen like a chat app's message bar: "tabs" sits above the tab bar (Pickbot's
 * screens keep it, Alex Dec 4 2026), "full" at the very bottom. Typing hides the tab bar, so focus drops it down.
 */
export function AskComposer({
  threadId,
  onSent,
  examples = false,
  placeholder = "Ask anything…",
  initialText = "",
  preset,
  focus = false,
  dock,
}: {
  threadId?: string;
  onSent?: () => void;
  examples?: boolean;
  placeholder?: string;
  /** Filled in from a "People like you are asking" card (lib/asking.ts); `preset` goes with the question. */
  initialText?: string;
  preset?: string;
  /** Open the keyboard right away (the deck card's "ask in your own words" slot). */
  focus?: boolean;
  dock?: "tabs" | "full";
}) {
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  // "Get answers from the crowd" (Alex, Nov 27): checked by default; unchecked keeps the question private.
  const [crowd, setCrowd] = useState(true);
  const file = useRef<HTMLInputElement>(null);

  async function add(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, 4 - photos.length);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        const url = await uploadImage(f);
        setPhotos((p) => [...p, url].slice(0, 4));
      } catch (e) {
        toast((e as Error).message, "error");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  async function send() {
    const t = text.trim();
    if (t.length < 3 || busy || uploading) return;
    setBusy(true);
    try {
      if (threadId) {
        await api(`/api/pickbot/${threadId}/followup`, { body: { text: t, photos } });
        setText("");
        setPhotos([]);
        onSent?.();
      } else {
        const { id } = await api<{ id: string }>("/api/pickbot/ask", { body: { text: t, photos, crowd, ...(preset ? { preset } : {}) } });
        router.push(`/ask/${id}`);
        return;
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      {examples && (
        <div className="space-y-2">
          <p className="px-1 text-[12px] font-semibold text-ink/50">Try one</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex, i) => (
              <button key={ex.q} type="button" className={`pb-chip pb-chip-${i + 1}`} onClick={() => setText(ex.q)}>
                <span aria-hidden>{ex.emoji}</span> {ex.q}
              </button>
            ))}
          </div>
        </div>
      )}
      <div
        className={cn(
          "space-y-2",
          dock && "sticky z-20 -mx-4 border-t border-zinc-200 bg-white px-3 pb-2.5 pt-2.5 md:bottom-0",
          dock === "tabs" && "bottom-[calc(3.625rem+env(safe-area-inset-bottom))] focus-within:bottom-0",
          dock === "full" && "bottom-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]",
        )}
      >
      <div className={cn("rounded-[24px] p-1.5", dock ? "bg-surface" : "card-ring bg-white shadow-soft")}>
        {(photos.length > 0 || uploading > 0) && (
          <div className="flex gap-2 p-1">
            {photos.map((p, i) => (
              <div key={p} className="relative size-16 overflow-hidden rounded-[10px]">
                <img src={p} alt={`Photo ${i + 1}`} className="size-full object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white" onClick={() => setPhotos(photos.filter((x) => x !== p))}>
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div key={`u${i}`} className="flex size-16 items-center justify-center rounded-[10px] bg-surface">
                <Loader2 className="size-5 animate-spin text-ink/50" />
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5">
          <textarea
            aria-label={threadId ? "Ask a follow-up" : "Ask Pickbot"}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 2000))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={initialText ? 3 : threadId || dock ? 1 : 2}
            autoFocus={!!initialText || focus}
            placeholder={placeholder}
            className="min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-[16px] text-ink outline-none placeholder:text-ink/40"
          />
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
          <button type="button" aria-label="Add photos" disabled={photos.length >= 4} className="flex size-11 items-center justify-center rounded-full text-ink/60 disabled:opacity-30" onClick={() => file.current?.click()}>
            <ImagePlus className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Send"
            disabled={text.trim().length < 3 || busy || uploading > 0}
            onClick={send}
            className="btn-primary flex size-11 items-center justify-center !rounded-full !p-0 transition disabled:opacity-30"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
          </button>
        </div>
      </div>
      {!threadId && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1.5">
          <label className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold transition", crowd ? "bg-green-soft text-green" : "bg-surface text-ink/60")}>
            <input type="checkbox" checked={crowd} onChange={(e) => setCrowd(e.target.checked)} className="sr-only" data-testid="pickbot-crowd-ask" />
            <Users className="size-4" aria-hidden />
            Get answers from the crowd
            {crowd && <Check className="size-3.5 stroke-[3]" aria-hidden />}
          </label>
          <span className="text-[12px] text-ink/50">{crowd ? "Anonymous · tap to turn off" : "Private · only you see it"}</span>
        </div>
      )}
      </div>
    </div>
  );
}
