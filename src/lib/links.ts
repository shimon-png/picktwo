/**
 * People type links the way they see them in the address bar ("amazon.com/dp/…", "www.zara.com/…").
 * Add https:// when there's no scheme; null when it still isn't a web link (Health, Dec 5 2026: "Invalid url" on Post).
 */
export function normalizeLink(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : /^\/\//.test(s) ? `https:${s}` : `https://${s}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  // A real host has a dot and no spaces ("my sister's dress" isn't a link).
  if (!/^[^\s.]+(\.[^\s.]+)+$/.test(u.hostname) && u.hostname !== "localhost") return null;
  return u.toString();
}

export const LINK_MESSAGE = "That doesn't look like a web link. Paste the full address, like amazon.com/…";
