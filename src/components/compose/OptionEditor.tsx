"use client";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { Camera, Link2, Loader2, Type, X } from "lucide-react";
import { api, toast, uploadImage } from "@/lib/client";
import { cn, formatPrice } from "@/lib/utils";
import { LINK_MESSAGE, normalizeLink } from "@/lib/links";

export type OptionDraft = {
  label: string;
  imageUrl?: string;
  url?: string;
  urlTitle?: string;
  urlImage?: string;
  priceCents?: number | null;
  currency?: string | null;
};

/**
 * One option slot on the New battle screen. Empty: dashed box with Photo · Link · Name.
 * Filled: preview with × to clear. The name input sits under the slot.
 */
export function OptionEditor({ side, value, onChange }: { side: "A" | "B"; value: OptionDraft; onChange: (v: OptionDraft) => void }) {
  const [mode, setMode] = useState<"pick" | "link" | "text">(value.url ? "link" : value.label && !value.imageUrl ? "text" : "pick");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(value.url ?? "");
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const isA = side === "A";
  const preview = value.imageUrl || value.urlImage;
  const filled = !!preview || !!value.url || mode === "text" || !!value.label.trim();

  async function onFile(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      const url = await uploadImage(f);
      onChange({ ...value, imageUrl: url });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const badLink = useRef<string | null>(null);
  async function fetchLink() {
    if (!link.trim() || link.trim() === value.url) return;
    // Bare addresses ("amazon.com/…") get https:// added; anything else isn't a link, so say so plainly and keep nothing broken.
    const full = normalizeLink(link);
    if (!full) {
      // Enter then blur would say it twice.
      if (badLink.current !== link) toast(LINK_MESSAGE);
      badLink.current = link;
      return;
    }
    if (full === value.url) return;
    setLink(full);
    setBusy(true);
    try {
      const r = await api<{ url: string; title: string; image: string | null; priceCents: number | null; currency: string | null }>("/api/unfurl", {
        body: { url: full },
      });
      onChange({
        ...value,
        url: r.url,
        urlTitle: r.title,
        urlImage: r.image ?? undefined,
        priceCents: r.priceCents,
        currency: r.currency,
        label: value.label || r.title.slice(0, 60),
      });
    } catch (e) {
      toast((e as Error).message, "error");
      onChange({ ...value, url: full });
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    onChange({ label: value.label });
    setLink("");
    setMode("pick");
  }

  return (
    <div className="flex flex-1 flex-col gap-1.5">
      <div
        className={cn(
          "relative min-h-[120px] flex-1 overflow-hidden rounded-xl",
          filled ? (isA ? "opt-light-a shadow-ring" : "opt-light-b shadow-ring") : cn("opt-light-empty", !isA && "opt-light-empty-b"),
        )}
      >
        <span
          className={cn("absolute left-2.5 top-2.5 z-10 flex size-5 items-center justify-center rounded-full border bg-white/80 text-[11px]", isA ? "border-a text-a" : "border-b text-b")}
          aria-hidden
        >
          {side}
        </span>

        {preview && <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />}

        {!preview && mode === "pick" && (
          <div className="flex size-full flex-wrap content-center items-center justify-center gap-2 p-3">
            {value.label.trim() && !busy && <p className="w-full pb-1 text-center text-lg leading-snug">{value.label}</p>}
            {busy ? (
              <Loader2 className="size-6 animate-spin opacity-50" aria-label="Uploading" />
            ) : (
              (
                [
                  ["Photo", Camera, () => fileRef.current?.click()],
                  ["Link", Link2, () => setMode("link")],
                  [
                    "Name",
                    Type,
                    () => {
                      setMode("text");
                      setTimeout(() => nameRef.current?.focus(), 0);
                    },
                  ],
                ] as const
              ).map(([label, Icon, on]) => (
                <button
                  key={label}
                  type="button"
                  onClick={on}
                  aria-label={`${label} for option ${side}`}
                  className="flex w-[76px] flex-col items-center gap-1 opt-light-btn rounded-lg py-2.5 text-[13px]"
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))
            )}
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        )}

        {!preview && mode === "link" && (
          <div className="flex size-full flex-col items-center justify-center gap-2 px-4">
            <input
              autoFocus
              className="input opt-light-input"
              placeholder="Paste a link"
              value={link}
              inputMode="url"
              onChange={(e) => setLink(e.target.value)}
              onBlur={fetchLink}
              onKeyDown={(e) => e.key === "Enter" && fetchLink()}
              aria-label={`Link for option ${side}`}
            />
            {busy && <Loader2 className="size-5 animate-spin text-zinc-400" />}
            {value.url && !busy && <span className="line-clamp-2 text-center text-xs opacity-70">{value.urlTitle ?? value.url}</span>}
          </div>
        )}

        {!preview && mode === "text" && (
          <div className="flex size-full items-center justify-center p-6 text-center text-lg">
            {value.label || <span className="opacity-50">Type a name below</span>}
          </div>
        )}

        {filled && (!!preview || !!value.url || mode !== "pick") && (
          <button type="button" onClick={clear} className="absolute right-2 top-2 z-10 rounded-full bg-black/55 p-1 text-white" aria-label={`Clear option ${side}`}>
            <X className="size-3.5" />
          </button>
        )}
        {value.priceCents != null && (
          <span className="absolute bottom-2 left-2.5 z-10 rounded bg-white/90 px-1.5 text-xs">{formatPrice(value.priceCents, value.currency)}</span>
        )}
      </div>
      <input
        ref={nameRef}
        className="input"
        placeholder={isA ? "e.g. Lego Art Set" : "e.g. Paint easel"}
        maxLength={60}
        value={value.label}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
        aria-label={`Name of option ${side}`}
      />
    </div>
  );
}
