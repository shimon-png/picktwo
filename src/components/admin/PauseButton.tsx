"use client";
import { useState } from "react";
import { api, toast } from "@/lib/client";

/** Low content moderation: pause a live battle (the poster is told) or undo a pause. */
export function PauseButton({ id, status }: { id: string; status: string }) {
  const [now, setNow] = useState(status);
  const [busy, setBusy] = useState(false);
  if (now !== "OPEN" && now !== "PAUSED") return <span className="text-xs text-zinc-500">{now.toLowerCase()}</span>;
  async function go() {
    const pause = now === "OPEN";
    if (pause && !confirm("Pause this battle? The poster will be told it needs more content.")) return;
    setBusy(true);
    try {
      const r = await api<{ status: string; told?: "email" | "browser" }>("/api/admin/low-content", { body: { id, pause } });
      setNow(r.status);
      toast(pause ? (r.told === "email" ? "Paused. The poster was emailed." : "Paused. The poster will see it in their browser.") : "Back live.");
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  }
  return (
    <button type="button" className={now === "OPEN" ? "btn-primary !px-3 !py-1.5 text-sm" : "btn-outline !px-3 !py-1.5 text-sm"} disabled={busy} onClick={go}>
      {now === "OPEN" ? "Pause" : "Unpause"}
    </button>
  );
}
