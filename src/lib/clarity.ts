/**
 * Microsoft Clarity helpers (pure + browser-safe). Clarity records heat maps and session replays; it never
 * records private screens: Pickbot chats, direct messages, settings and admin pages pause recording
 * (`isPrivatePath`). Typed text is masked by Clarity itself (keep the project's masking on "Balanced" or "Strict").
 */

/** Screens Clarity must never record. */
export const PRIVATE_PREFIXES = ["/ask", "/messages", "/settings", "/admin", "/api"] as const;

export function isPrivatePath(path: string | null | undefined): boolean {
  if (!path) return false;
  const p = path.split(/[?#]/)[0].toLowerCase();
  return PRIVATE_PREFIXES.some((pre) => p === pre || p.startsWith(pre + "/"));
}

/**
 * Data-brain events also sent to Clarity as custom events, so replays and heat maps can be filtered by the step
 * someone reached (e.g. "saw the sign-up gate", "deck ran out"). Names only, never props (no free text leaves).
 * High-volume or noise events stay out.
 */
const SKIP = new Set(["session_start", "page_view", "engaged", "device_hints", "home_click"]);

export function clarityEventFor(name: string): string | null {
  return SKIP.has(name) ? null : name;
}

type ClarityFn = (...args: unknown[]) => void;

/** Calls window.clarity when it exists. Never throws. */
export function clarity(...args: unknown[]) {
  try {
    if (typeof window === "undefined") return;
    const fn = (window as unknown as { clarity?: ClarityFn }).clarity;
    if (typeof fn === "function") fn(...args);
  } catch {}
}
