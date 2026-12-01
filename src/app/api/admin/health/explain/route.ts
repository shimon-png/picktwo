import { z } from "zod";
import { handler } from "@/server/api";
import { requireAdmin } from "@/server/viewer";
import { explainIssue, explainMissing } from "@/server/services/error-explain";
export const maxDuration = 120;

const input = z.union([
  z.object({ fingerprint: z.string().regex(/^[0-9a-f]{16}$/), refresh: z.boolean().optional() }),
  z.object({ all: z.literal(true) }),
]);

/** Health tab: explain one problem (what / why / fix / priority), or every open one not explained yet. Admins only. */
export const POST = handler(async (req) => {
  await requireAdmin();
  const body = input.parse(await req.json());
  if ("all" in body) return { explained: await explainMissing() };
  return { explain: await explainIssue(body.fingerprint, { refresh: body.refresh }) };
});
