import { handler } from "@/server/api";
import { getViewer } from "@/server/viewer";
import { rateLimit } from "@/server/ratelimit";
import { enabledProviders } from "@/server/auth";
import { signupPrefill } from "@/server/services/about";
import { isAppUserAgent } from "@/lib/native";

/** One-tap sign-up card: what we can fill in for this guest, and whether Google sign-in is available. */
// Not in the iPhone app: Google refuses sign-in inside app web views, and Apple would require Sign in with Apple next to it.
export const GET = handler(async (req) => {
  const viewer = await getViewer();
  await rateLimit("generic", `prefill:${viewer.deviceId ?? "anon"}`);
  return { ...(await signupPrefill(viewer.deviceId)), google: enabledProviders.google && !isAppUserAgent(req.headers.get("user-agent")) };
});
