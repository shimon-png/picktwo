import { appSiteAssociation } from "@/lib/native";

/**
 * Universal links for the iPhone app: battle, Pickbot and profile links open in the app when it's installed.
 * Needs APPLE_TEAM_ID (the 10-character Team ID from developer.apple.com → Membership); without it, 404.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const team = process.env.APPLE_TEAM_ID;
  if (!team) return new Response("Not found", { status: 404 });
  return Response.json(appSiteAssociation(team, process.env.APNS_TOPIC || "ai.crowdpick.app"), { headers: { "Cache-Control": "public, max-age=3600" } });
}
