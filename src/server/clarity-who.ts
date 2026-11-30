import { createHash } from "node:crypto";

/**
 * Clarity's `who` tag: the account id, else "g_" + a short hash of the device id (the raw device id never leaves).
 * Shown on the admin journey page so a person's Clarity replays can be found (filter by custom tag `who`).
 */
export function clarityWho(userId: string | null | undefined, deviceId: string | null | undefined): string {
  if (userId) return userId;
  if (!deviceId) return "anon";
  return "g_" + createHash("sha256").update(deviceId).digest("hex").slice(0, 12);
}
