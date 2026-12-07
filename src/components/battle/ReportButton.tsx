"use client";
import { useState } from "react";
import { Flag } from "lucide-react";
import { api, toast } from "@/lib/client";
import { REPORT_REASONS } from "@/server/services/safety";

const REASONS = REPORT_REASONS;

export function ReportButton({ targetType, targetId, small }: { targetType: "BATTLE" | "REASON" | "USER"; targetId: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  async function send(reason: string, details?: string) {
    try {
      const r = await api<{ hidden?: boolean }>("/api/reports", { body: { targetType, targetId, reason, ...(details?.trim() ? { details: details.trim().slice(0, 500) } : {}) } });
      toast(r.hidden ? "Thanks. It's hidden while our team reviews it." : "Thanks. Our team will review it.");
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setOpen(false);
    setNoting(false);
    setNote("");
  }
  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          setNoting(false);
        }}
        className={small ? "rounded-full p-1 hover:bg-zinc-100" : "btn-ghost !px-3 !py-1.5 text-zinc-500"}
        aria-label="Report"
        aria-expanded={open}
      >
        <Flag className={small ? "size-3.5" : "size-4"} /> {!small && "Report"}
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-20 mb-2 w-56 rounded-[14px] bg-white p-1.5 shadow-lift" role="menu">
          {noting ? (
            // "Something else" asks what's wrong so the team can tell what to look at (Alex, Dec 6 2026).
            <div className="space-y-2 p-1.5">
              <label className="block text-sm font-medium" htmlFor={`report-note-${targetId}`}>
                What&apos;s wrong? <span className="font-normal text-zinc-500">(optional)</span>
              </label>
              <textarea
                id={`report-note-${targetId}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={3}
                autoFocus
                className="input w-full text-sm"
                placeholder="Tell our team what you saw"
              />
              <button onClick={() => send("other", note)} className="btn-primary w-full !py-1.5 text-sm">
                Send report
              </button>
            </div>
          ) : (
            REASONS.map((r) => (
              <button
                key={r.id}
                role="menuitem"
                onClick={() => (r.id === "other" ? setNoting(true) : send(r.id))}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100"
              >
                {r.label}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
