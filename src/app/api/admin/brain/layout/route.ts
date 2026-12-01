import { z } from "zod";
import { handler } from "@/server/api";
import { requireAdmin } from "@/server/viewer";
import { getBrainLayout, setBrainLayout } from "@/server/services/brain-layout";

/** Admin: the shared order of the Brain's top-screen sections (pinned + order), same for every admin. */
export const GET = handler(async () => {
  await requireAdmin();
  return getBrainLayout();
});

export const POST = handler(async (req) => {
  const admin = await requireAdmin();
  const body = z.object({ order: z.array(z.string().max(40)).max(40), pinned: z.array(z.string().max(40)).max(40) }).parse(await req.json());
  return setBrainLayout(body, admin.handle ?? admin.name ?? "an admin");
});
