"use client";
/**
 * A Brain card that folds away with a tap on its title (Alex, Dec 1 2026: "make each section collapsible"). Whether
 * it's open is remembered in this browser per card (`cp:brain-fold`), so each admin keeps their own view.
 */
import { useEffect, useRef } from "react";

const KEY = "cp:brain-fold";

function readAll(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function Fold({ storeKey, defaultOpen, id, title, children }: { storeKey?: string; defaultOpen: boolean; id?: string; title: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!storeKey || !ref.current) return;
    const saved = readAll()[storeKey];
    if (typeof saved === "boolean") ref.current.open = saved;
  }, [storeKey]);
  return (
    <details
      ref={ref}
      id={id}
      open={defaultOpen}
      className="card group scroll-mt-16 p-4"
      onToggle={(e) => {
        if (!storeKey) return;
        const open = (e.currentTarget as HTMLDetailsElement).open;
        try {
          const all = readAll();
          if (open === defaultOpen) delete all[storeKey];
          else all[storeKey] = open;
          localStorage.setItem(KEY, JSON.stringify(all));
        } catch {}
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 font-sans font-medium [&::-webkit-details-marker]:hidden">
        <span className="mr-auto">{title}</span>
        <span className="text-xs font-normal text-accent group-open:hidden">Show ›</span>
        <span className="hidden text-xs font-normal text-accent group-open:inline">Hide</span>
      </summary>
      <div className="mt-2 space-y-2">{children}</div>
    </details>
  );
}
