import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { issueDetail, listIssues } from "@/server/services/health";

export const dynamic = "force-dynamic";

/**
 * Read-only list of open Health problems for the scheduled error check (Alex, Dec 2 2026: "check 4 times per day,
 * fix them, ask me to merge"). Bearer token = env HEALTH_READ_TOKEN (unset = off). No people: occurrences carry
 * time, device, release, page and code trace only, never user or device ids.
 */
export async function GET(req: Request) {
  const token = process.env.HEALTH_READ_TOKEN ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = token.length >= 24 && got.length === token.length && timingSafeEqual(Buffer.from(got), Buffer.from(token));
  if (!ok) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Not allowed" } }, { status: 401 });
  const issues = (await listIssues()).filter((i) => i.status !== "FIXED");
  const out = await Promise.all(
    issues.map(async (i) => {
      const d = await issueDetail(i.fingerprint);
      const recent = (d?.occ ?? []).slice(0, 3).map((o) => ({ at: o.at, guest: o.guest, code: o.code, status: o.status, release: o.release, page: o.page, field: o.field, device: o.device, stack: o.stack }));
      return { ...i, recent };
    }),
  );
  return NextResponse.json({ at: new Date().toISOString(), issues: out });
}
