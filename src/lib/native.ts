/**
 * The iPhone app (Capacitor shell in `mobile/`, Dec 2 2026) loads crowdpick.ai in a web view and adds "CrowdPickApp/1"
 * to the user-agent. Native plugins are reached through `window.Capacitor` (injected by the app), so the website
 * ships no Capacitor code. Everything falls back to the plain web behaviour outside the app.
 */

export const APP_UA_MARK = "CrowdPickApp/";

/** Pure: is this user-agent the Crowd Pick iPhone app? Server code uses it to hide Google sign-in and web push. */
export function isAppUserAgent(ua: string | null | undefined): boolean {
  return !!ua && ua.includes(APP_UA_MARK);
}

/** Pure: an APNs device token is 64+ hex characters (Apple says don't assume the length; cap it). */
export function isApnsToken(token: unknown): token is string {
  return typeof token === "string" && /^[0-9a-f]{64,200}$/i.test(token);
}

type Plugin = Record<string, (...args: never[]) => Promise<unknown>> & { addListener?: (e: string, cb: (x: never) => void) => unknown };
type Cap = { isNativePlatform?: () => boolean; Plugins?: Record<string, Plugin | undefined> };

function cap(): Cap | null {
  if (typeof window === "undefined") return null;
  const c = (window as unknown as { Capacitor?: Cap }).Capacitor;
  return c?.isNativePlatform?.() ? c : null;
}

/** A native plugin when running inside the app, else null. */
export function nativePlugin<T = Plugin>(name: string): T | null {
  return (cap()?.Plugins?.[name] as T | undefined) ?? null;
}

export function isNativeApp(): boolean {
  return !!cap() || (typeof navigator !== "undefined" && isAppUserAgent(navigator.userAgent));
}

/** A tap of the phone's haptic engine in the app; a short web vibration elsewhere (Android Chrome). */
export function haptic(ms = 12) {
  try {
    const h = nativePlugin<{ impact: (o: { style: string }) => Promise<void> }>("Haptics");
    if (h) {
      h.impact({ style: ms >= 20 ? "MEDIUM" : "LIGHT" }).catch(() => {});
      return;
    }
    navigator.vibrate?.(ms);
  } catch {}
}

/** The iPhone share sheet in the app. Returns false outside the app so callers use navigator.share / copy. */
export async function nativeShare(d: { title: string; text: string; url: string }): Promise<boolean> {
  const s = nativePlugin<{ share: (o: { title: string; text: string; url: string; dialogTitle?: string }) => Promise<unknown> }>("Share");
  if (!s) return false;
  try {
    await s.share({ ...d, dialogTitle: d.title });
  } catch {
    // Closing the sheet rejects; that's fine.
  }
  return true;
}

/** Pure: the apple-app-site-association file. Links to these paths open in the app; admin, API and /go stay on the web. */
export function appSiteAssociation(teamId: string, bundleId: string) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${bundleId}`],
          components: [
            { "/": "/api/*", exclude: true },
            { "/": "/admin*", exclude: true },
            { "/": "/go/*", exclude: true },
            { "/": "/b/*" },
            { "/": "/ask*" },
            { "/": "/vote*" },
            { "/": "/post*" },
            { "/": "/you*" },
            { "/": "/u/*" },
            { "/": "/results*" },
            { "/": "/messages*" },
            { "/": "/" },
          ],
        },
      ],
    },
  };
}
