import { z } from "zod";
import { handler } from "@/server/api";
import { requireAdmin } from "@/server/viewer";
import { pauseBattle, unpauseBattle } from "@/server/services/low-content";

/** Admin, low content moderation: pause a live battle (tells the poster) or undo it. */
export const POST = handler(async (req) => {
  const admin = await requireAdmin();
  const body = z.object({ id: z.string().min(1).max(64), pause: z.boolean() }).parse(await req.json());
  return body.pause ? pauseBattle(body.id, admin) : unpauseBattle(body.id, admin);
});
