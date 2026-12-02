import { z } from "zod";
import { handler } from "@/server/api";
import { requireUser } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { saveNativePushToken } from "@/server/services/push";
import { isApnsToken } from "@/lib/native";

const body = z.object({ token: z.string().refine(isApnsToken, "Not a device token") });

/** Save the iPhone app's APNs device token for the signed-in person. */
export const POST = handler(async (req) => {
  const user = await requireUser();
  await rateLimit("generic", `push:${user.id}`);
  await saveNativePushToken(user.id, body.parse(await req.json()).token);
  return { ok: true };
});
