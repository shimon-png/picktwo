import { z } from "zod";
import { handler, clientIp } from "@/server/api";
import { getViewer } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { recordError } from "@/server/services/errors";

const input = z.object({
  kind: z.enum(["crash", "promise", "toast", "fetch"]),
  message: z.string().max(1000),
  code: z.coerce.string().max(40).optional(),
  status: z.number().int().min(0).max(999).optional(),
  path: z.string().max(300),
  meta: z.record(z.unknown()).refine((m) => JSON.stringify(m).length <= 2000, "meta too large").optional(),
});

/** Browser errors for the Health tab (lib/report-error.ts). Rate limited per IP; never free text typed by people. */
export const POST = handler(async (req) => {
  await rateLimit("clientErrors", await clientIp());
  const e = input.parse(await req.json());
  const { user, deviceId } = await getViewer();
  await recordError({ source: "client", kind: e.kind, message: e.message, code: e.code ?? null, status: e.status ?? null, path: e.path, userId: user?.id ?? null, deviceId, meta: { ...(e.meta ?? {}), ua: req.headers.get("user-agent")?.slice(0, 200) } });
  return { ok: true };
});
