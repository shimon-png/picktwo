import { after } from "next/server";
import { z } from "zod";
import { handler, clientIp } from "@/server/api";
import { getViewer } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { AppError } from "@/server/errors";
import { track } from "@/server/analytics";
import { createBattle } from "@/server/services/battles";
import { emailBattleLive } from "@/server/services/lifecycle";
import { guestPost } from "@/server/services/post-gate";
import { profileIncomplete } from "@/lib/profile";
import { TITLE_MAX } from "@/lib/constants";

const okImage = (s: string) => s.startsWith("https://") || s.startsWith("data:image/");

const input = z.object({
  title: z.string().trim().min(8, "Ask a full question").max(TITLE_MAX),
  a: z.string().trim().min(1, "Give option A a name").max(60),
  b: z.string().trim().min(1, "Give option B a name").max(60),
  /** Optional photo per option (from /api/upload). */
  imageA: z.string().max(2_000_000).refine(okImage, "Invalid image").optional(),
  imageB: z.string().max(2_000_000).refine(okImage, "Invalid image").optional(),
  /** Signed-in only; guests always post anonymously. */
  showName: z.boolean().default(false),
  /** Guests confirm they're 18+ (the product's rule) since they never went through sign-up. */
  adult: z.boolean().optional(),
});

/**
 * The "post a question to keep voting" quick form (services/post-gate.ts). Signed in: a normal battle (anonymous
 * unless they choose to show their name). Guest: posted anonymously through their browser's hidden account.
 */
export const POST = handler(async (req) => {
  const viewer = await getViewer();
  const key = viewer.user?.id ?? viewer.deviceId ?? (await clientIp());
  await rateLimit("createBattleHour", key);
  await rateLimit("createBattleDay", key);
  const i = input.parse(await req.json());
  const battle = {
    title: i.title,
    context: "",
    tags: {},
    visibility: "PUBLIC" as const,
    deadlineHours: 24,
    options: [
      { label: i.a, imageUrl: i.imageA },
      { label: i.b, imageUrl: i.imageB },
    ] as [{ label: string; imageUrl?: string }, { label: string; imageUrl?: string }],
  };
  let slug: string;
  if (viewer.user) {
    if (profileIncomplete(viewer.user)) throw new AppError("FORBIDDEN", "Finish signing up before posting");
    const res = await createBattle(viewer.user, { ...battle, anonymous: !i.showName } as Parameters<typeof createBattle>[1], { quick: true });
    track("post_gate_posted", { guest: false, slug: res.slug, anon: !i.showName }, { userId: viewer.user.id });
    slug = res.slug;
    after(() => emailBattleLive(res.slug));
  } else {
    if (!viewer.deviceId) throw new AppError("VALIDATION", "Please enable cookies to post");
    if (!i.adult) throw new AppError("VALIDATION", "Please confirm you're 18 or older");
    const res = await guestPost(viewer.deviceId, battle as Parameters<typeof guestPost>[1]);
    slug = res.slug;
  }
  return { slug };
});
