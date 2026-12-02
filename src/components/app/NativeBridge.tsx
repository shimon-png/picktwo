"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { nativePlugin } from "@/lib/native";

type Listener = (e: string, cb: (x: never) => void) => unknown;
type PushPlugin = {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  addListener: Listener;
};

let wired = false;

/** Sends the APNs token to the server (guests get a 401, which is fine: they register again after signing in). */
function wirePush(p: PushPlugin, go: (path: string) => void) {
  if (wired) return;
  wired = true;
  p.addListener("registration", ((t: { value: string }) => {
    fetch("/api/push/native", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t.value }) }).catch(() => {});
  }) as never);
  p.addListener("pushNotificationActionPerformed", ((a: { notification?: { data?: { url?: string } } }) => {
    const url = a.notification?.data?.url;
    if (url) go(url);
  }) as never);
}

/** Asks for notification permission in the iPhone app and registers. Returns whether it's on. */
export async function enableNativePush(go: (path: string) => void = (p) => (location.href = p)): Promise<boolean | null> {
  const p = nativePlugin<PushPlugin>("PushNotifications");
  if (!p) return null;
  wirePush(p, go);
  let perm = (await p.checkPermissions()).receive;
  if (perm === "prompt" || perm === "prompt-with-rationale") perm = (await p.requestPermissions()).receive;
  if (perm !== "granted") return false;
  await p.register();
  return true;
}

/** In the iPhone app: opens battle links (universal links, crowdpick://) in place and refreshes the push token. */
export function NativeBridge() {
  const router = useRouter();
  useEffect(() => {
    const go = (path: string) => {
      try {
        const u = new URL(path, location.origin);
        if (u.origin === location.origin) router.push(u.pathname + u.search + u.hash);
        else location.href = u.href;
      } catch {}
    };
    const app = nativePlugin<{ addListener: Listener }>("App");
    app?.addListener("appUrlOpen", ((e: { url: string }) => {
      try {
        const u = new URL(e.url);
        // crowdpick://b/abc → /b/abc ; https://crowdpick.ai/b/abc → /b/abc
        const path = u.protocol === "crowdpick:" ? `/${u.host}${u.pathname}`.replace(/\/+$/, "") || "/" : u.pathname;
        go(path + u.search);
      } catch {}
    }) as never);
    const p = nativePlugin<PushPlugin>("PushNotifications");
    if (!p) return;
    wirePush(p, go);
    p.checkPermissions()
      .then((r) => (r.receive === "granted" ? p.register() : undefined))
      .catch(() => {});
  }, [router]);
  return null;
}
