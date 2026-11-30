import { z } from "zod";
import { handler } from "@/server/api";
import { requireAdmin } from "@/server/viewer";
import { ISSUE_STATUSES, setIssueStatus } from "@/server/services/health";

const input = z.object({ fingerprint: z.string().regex(/^[0-9a-f]{16}$/), status: z.enum(ISSUE_STATUSES) });

/** Health tab: set a problem's status (New / Looking / Fixed / Ignore). Admins only. */
export const POST = handler(async (req) => {
  await requireAdmin();
  const { fingerprint, status } = input.parse(await req.json());
  await setIssueStatus(fingerprint, status);
  return { ok: true };
});
