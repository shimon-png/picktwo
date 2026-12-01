"use client";
/**
 * The Brain's top screen as movable, collapsible sections (Alex, Dec 1 2026).
 * - Tap a section's bar to fold it away (remembered in this browser only, so Alex and Shimon each keep their own).
 * - Pin puts a section at the top; hold the bar (or drag it with a mouse) and drop it on another section to swap them.
 *   The order is saved for every admin (`POST /api/admin/brain/layout`, app_config `brain_layout`).
 * Pure order rules: `lib/brain-layout.ts`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, GripVertical, Pin, PinOff } from "lucide-react";
import { BRAIN_BLOCKS, DEFAULT_LAYOUT, moveBlock, normalizeLayout, sameLayout, swapBlocks, togglePin, type BrainBlockId, type BrainLayout } from "@/lib/brain-layout";
import { api, toast } from "@/lib/client";

const COLLAPSED_KEY = "cp:brain-collapsed";
const HOLD_MS = 350;

function readCollapsed(): BrainBlockId[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

type Drag = { id: BrainBlockId; startY: number; dy: number; over: BrainBlockId | null };

export function BrainBoard({ layout: initial, by, blocks }: { layout: BrainLayout; by?: string; blocks: Partial<Record<BrainBlockId, React.ReactNode>> }) {
  const [layout, setLayout] = useState<BrainLayout>(() => normalizeLayout(initial));
  const [collapsed, setCollapsed] = useState<BrainBlockId[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [movedBy, setMovedBy] = useState(by);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const justDragged = useRef(false);

  useEffect(() => setCollapsed(readCollapsed()), []);

  const toggleCollapsed = (id: BrainBlockId) =>
    setCollapsed((c) => {
      const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  const save = useCallback(
    async (next: BrainLayout) => {
      const before = layout;
      if (sameLayout(before, next)) return;
      setLayout(next);
      try {
        const saved = await api<{ by?: string }>("/api/admin/brain/layout", { method: "POST", body: next });
        setMovedBy(saved.by);
      } catch {
        setLayout(before);
        toast("Couldn't save the new order. Try again in a moment.", "error");
      }
    },
    [layout],
  );

  /** Long-press (touch) or a small drag (mouse) on a section's bar starts moving it. */
  const onPointerDown = (id: BrainBlockId) => (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button:not([data-grip]), a")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const touch = e.pointerType !== "mouse";
    let active = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const begin = () => {
      active = true;
      justDragged.current = true;
      if (touch) navigator.vibrate?.(15);
      setDrag({ id, startY, dy: 0, over: null });
    };
    const blockTouchScroll = (ev: TouchEvent) => {
      if (active) ev.preventDefault();
    };
    const move = (ev: PointerEvent) => {
      if (!active) {
        const far = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (touch && far > 8) return finish(false); // a scroll, not a hold
        if (!touch && far > 5) begin();
        if (!active) return;
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-block]");
      const over = (el?.dataset.block as BrainBlockId | undefined) ?? null;
      setDrag((d) => (d ? { ...d, dy: ev.clientY - d.startY, over: over && over !== id ? over : null } : d));
    };
    const finish = (drop: boolean) => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("touchmove", blockTouchScroll);
      const d = dragRef.current;
      if (active && drop && d?.over) void save(swapBlocks(layout, id, d.over));
      if (active) setDrag(null);
      // Let the click that follows a drag be ignored, then reset.
      setTimeout(() => (justDragged.current = false), 0);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);

    if (touch) timer = setTimeout(begin, HOLD_MS);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("touchmove", blockTouchScroll, { passive: false });
  };

  const changed = !sameLayout(layout, DEFAULT_LAYOUT);

  return (
    <div className="space-y-3">
      {layout.order.map((id) => {
        const node = blocks[id];
        if (node == null) return null;
        const label = BRAIN_BLOCKS.find((b) => b.id === id)!.label;
        const isPinned = layout.pinned.includes(id);
        const isClosed = collapsed.includes(id);
        const dragging = drag?.id === id;
        const target = drag?.over === id;
        return (
          <div
            key={id}
            data-block={id}
            className={`relative rounded-[18px] transition-shadow ${dragging ? "z-30 bg-page shadow-lift ring-2 ring-violet" : ""} ${target ? "outline-2 outline-dashed outline-offset-2 outline-a" : ""}`}
            style={dragging ? { transform: `translateY(${drag!.dy}px)`, transition: "none" } : undefined}
          >
            <div
              onPointerDown={onPointerDown(id)}
              onClick={() => !justDragged.current && toggleCollapsed(id)}
              onContextMenu={(e) => e.preventDefault()}
              className={`flex cursor-grab select-none items-center gap-1.5 rounded-xl px-1.5 py-1 [touch-action:pan-y] [-webkit-touch-callout:none] active:cursor-grabbing ${isClosed ? "card !py-2.5" : ""}`}
              aria-expanded={!isClosed}
            >
              <button
                type="button"
                data-grip
                className="grid size-7 place-items-center rounded-lg text-violet hover:bg-violet-soft"
                aria-label={`Move ${label}. Arrow keys move it up or down; or hold the bar and drag.`}
                title="Hold and drag to swap places"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    void save(moveBlock(layout, id, e.key === "ArrowUp" ? -1 : 1));
                  }
                }}
              >
                <GripVertical className="size-4" aria-hidden />
              </button>
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
              {isPinned && <span className="rounded-full bg-violet px-2 py-0.5 text-[10px] font-semibold text-white">Pinned</span>}
              {target && <span className="text-[11px] font-medium text-a">Drop to swap</span>}
              <span className="ml-auto" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void save(togglePin(layout, id));
                }}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${isPinned ? "bg-violet text-white" : "text-violet hover:bg-violet-soft"}`}
                title={isPinned ? "Unpin (for everyone)" : "Pin to the top (for everyone)"}
              >
                {isPinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
                {isPinned ? "Unpin" : "Pin to top"}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapsed(id);
                }}
                className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-accent hover:bg-violet-soft"
                aria-label={isClosed ? `Show ${label}` : `Hide ${label}`}
              >
                {isClosed ? "Show" : "Hide"}
                <ChevronDown className={`size-3.5 transition-transform ${isClosed ? "-rotate-90" : ""}`} aria-hidden />
              </button>
            </div>
            {!isClosed && <div className="space-y-4">{node}</div>}
          </div>
        );
      })}
      <p className="text-[11px] text-zinc-500">
        Tap a bar to hide or show that section (just for you). Pin, or hold a bar and drag it onto another to swap them: the order is the same for every admin
        {movedBy ? `, last changed by ${movedBy}` : ""}.
        {changed && (
          <>
            {" "}
            <button type="button" className="text-accent underline underline-offset-2" onClick={() => void save(DEFAULT_LAYOUT)}>
              Reset order
            </button>
          </>
        )}
      </p>
    </div>
  );
}
