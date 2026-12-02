import { refreshEngagement } from "@/server/services/engagement";
import { tagUntagged } from "@/server/services/tagging";
import { sendWinbacks } from "@/server/services/winback";
import { ensureZipIncome } from "@/server/services/passive";
import { closeDueBattles, sendReminders, decayPoints, dailyRollup } from "@/server/services/jobs";
import { runDailyEmails, runHourlyEmails } from "@/server/services/lifecycle";
import { deliverPickbotResults, purgeOldThreads } from "@/server/services/pickbot";
import { runAutoSeed } from "@/server/services/auto-seed";
import { sendHealthDigest } from "@/server/services/health";
import { pauseFlaggedBattles } from "@/server/services/low-content";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOBS: Record<string, () => Promise<unknown>> = {
  "close-battles": () => closeDueBattles(),
  reminders: () => sendReminders(),
  decay: () => decayPoints(),
  rollups: () => dailyRollup(),
  engagement: () => refreshEngagement(),
  tagging: () => tagUntagged(60),
  winback: () => sendWinbacks(),
  "health-digest": () => sendHealthDigest(),
  // Vercel Pro: every hour. Closes battles on time and sends the time-based emails (docs/emails.md).
  hourly: async () => ({
    closed: await closeDueBattles(),
    emails: await runHourlyEmails(),
    pickbotResults: await deliverPickbotResults(),
    // Hourly so new battles (incl. auto-seeded ones) get AI tags before people's taste profiles need them.
    tagging: await tagUntagged(100),
    // Pauses battles whose text the word filter flags (disguised slurs that got through before it learned them).
    wordFilter: await pauseFlaggedBattles().catch((e) => ({ error: String(e) })),
  }),
  "word-filter": () => pauseFlaggedBattles(),
  "pickbot-results": () => deliverPickbotResults(),
  // Hourly, on its own so a slow batch never delays the emails: more seed battles when the 10th top voter runs low.
  "auto-seed": () => runAutoSeed(),
  // Once a day.
  daily: async () => ({
    closed: await closeDueBattles(),
    reminders: await sendReminders(),
    decayed: await decayPoints(),
    rollup: await dailyRollup(),
    engagement: await refreshEngagement(),
    tagging: await tagUntagged(40),
    winback: await sendWinbacks(),
    emails: await runDailyEmails(),
    zipIncome: await ensureZipIncome(),
    pickbotPurged: await purgeOldThreads(),
    healthDigest: await sendHealthDigest().catch((e) => ({ error: String(e) })),
  }),
};

export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const { job } = await params;
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return Response.json({ error: { code: "FORBIDDEN", message: "Bad cron secret" } }, { status: 403 });
  const fn = JOBS[job];
  if (!fn) return Response.json({ error: { code: "NOT_FOUND", message: "Unknown job" } }, { status: 404 });
  const result = await fn();
  return Response.json({ ok: true, job, result });
}
