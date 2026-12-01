import { z } from "zod";
import { handler } from "@/server/api";
import { getViewer } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { markPausedNoticesSeen, pausedNotices } from "@/server/services/low-content";

/** "Your battle was paused" notices for people we couldn't email (signed in, or the guest's browser). */
export const GET = handler(async () => pausedNotices(await getViewer()));

export const POST = handler(async (req) => {
  const viewer = await getViewer();
  await rateLimit("generic", `paused:${viewer.user?.id ?? viewer.deviceId ?? "anon"}`);
  const { ids } = z.object({ ids: z.array(z.string().min(1).max(64)).max(10) }).parse(await req.json());
  return markPausedNoticesSeen(viewer, ids);
});
