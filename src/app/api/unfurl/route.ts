import { z } from "zod";
import { handler } from "@/server/api";
import { requireUser } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { unfurl } from "@/server/unfurl";
import { LINK_MESSAGE, normalizeLink } from "@/lib/links";

export const POST = handler(async (req) => {
  const user = await requireUser();
  await rateLimit("unfurl", user.id);
  // "amazon.com/…" works too: https:// is added (normalizeLink); non-links get a plain line instead of "Invalid url".
  const { url } = z
    .object({ url: z.preprocess((v) => (typeof v === "string" ? normalizeLink(v) ?? v : v), z.string().max(2000).refine((u) => normalizeLink(u) === u, LINK_MESSAGE)) })
    .parse(await req.json());
  return unfurl(url);
});
