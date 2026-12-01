"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, toast } from "@/lib/client";

const OPTIONS = [
  { id: "NEW", label: "New", on: "bg-pink-soft text-pink" },
  { id: "LOOKING", label: "Looking", on: "bg-amber-soft text-amber-700" },
  { id: "FIXED", label: "Fixed", on: "bg-green-soft text-green" },
  { id: "IGNORE", label: "Ignore", on: "bg-zinc-100 text-zinc-600" },
] as const;

/** New / Looking / Fixed / Ignore pills for one problem, so Alex and Shimon don't chase the same one. */
export function IssueStatus({ fingerprint, status, onChange }: { fingerprint: string; status: string; onChange?: (s: string) => void }) {
  const [cur, setState] = useState(status);
  const setCur = (s: string) => {
    setState(s);
    onChange?.(s);
  };
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-1">
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          className={`rounded-full px-2 py-0.5 text-[11px] ${cur === o.id ? o.on + " font-semibold" : "border border-ink/10 text-ink/60"}`}
          onClick={async () => {
            const prev = cur;
            setCur(o.id);
            try {
              await api("/api/admin/health/status", { body: { fingerprint, status: o.id } });
              router.refresh();
            } catch (e) {
              setCur(prev);
              toast((e as Error).message, "error");
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
