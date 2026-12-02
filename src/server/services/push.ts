/**
 * Web push (PRD phase 4): a notification on the phone when a Pickbot crowd battle's results are in (more kinds can
 * use `sendPush`). Needs VAPID keys: NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (+ VAPID_SUBJECT, a mailto: or
 * https: contact). Without them it's off. On iPhone, push works once crowdpick is added to the home screen.
 * The iPhone app's native tokens (endpoint `apns:<token>`) go through APNs instead (`services/apns.ts`).
 */
import { sendNotification, setVapidDetails } from "web-push";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { pushSubscriptions } from "../db/schema";
import { track } from "../analytics";
import { APNS_PREFIX, apnsConfigured, apnsOutcome, sendApns, type ApnsEnv } from "./apns";

export const webPushConfigured = () => !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const pushConfigured = () => webPushConfigured() || apnsConfigured();

let ready = false;
function init() {
  if (ready) return;
  setVapidDetails(process.env.VAPID_SUBJECT || "https://crowdpick.ai/contact", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  ready = true;
}

export async function savePushSubscription(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  await db
    .insert(pushSubscriptions)
    .values({ userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  track("push_subscribed", {}, { userId });
}

/** The iPhone app's APNs device token. `auth` keeps the APNs environment that last accepted it. */
export async function saveNativePushToken(userId: string, token: string) {
  const endpoint = APNS_PREFIX + token.toLowerCase();
  await db
    .insert(pushSubscriptions)
    .values({ userId, endpoint, p256dh: "apns", auth: "production" })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId } });
  track("push_subscribed", { native: true }, { userId });
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** Sends to every browser the person allowed. Never throws; gone subscriptions (404/410) are removed. */
export async function sendPush(userId: string, msg: { title: string; body: string; url: string; tag?: string }) {
  if (!pushConfigured()) return 0;
  try {
    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    let sent = 0;
    for (const s of subs) {
      if (s.endpoint.startsWith(APNS_PREFIX)) {
        if (apnsConfigured() && (await sendNative(s.id, s.endpoint.slice(APNS_PREFIX.length), s.auth as ApnsEnv, msg))) sent++;
        continue;
      }
      if (!webPushConfigured()) continue;
      init();
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 86400 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        else console.error("[push]", code, (e as Error).message);
      }
    }
    if (sent) track("push_sent", { tag: msg.tag ?? null, devices: sent }, { userId });
    return sent;
  } catch (e) {
    console.error("[push]", e);
    return 0;
  }
}

async function sendNative(id: string, token: string, env: ApnsEnv, msg: { title: string; body: string; url: string; tag?: string }) {
  let e: ApnsEnv = env === "sandbox" ? "sandbox" : "production";
  for (let i = 0; i < 2; i++) {
    const r = await sendApns(token, msg, e);
    const next = apnsOutcome(r, e);
    if (next === "sent") {
      if (e !== env) await db.update(pushSubscriptions).set({ auth: e }).where(eq(pushSubscriptions.id, id));
      return true;
    }
    if (next === "retry_sandbox") {
      e = "sandbox";
      continue;
    }
    if (next === "remove") await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
    else console.error("[apns]", r.status, r.reason);
    return false;
  }
  return false;
}
