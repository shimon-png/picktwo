/**
 * Health tab explanations (Alex, Dec 1 2026: "click on each one and it expands … an AI explanation for what this is
 * and how to fix it and what the priority is to fix it"). One explanation per problem, saved on `error_issue.explain`.
 * Known problems (third-party scripts, the swear filter) are explained by rule; the rest by Claude
 * (`ANTHROPIC_API_KEY`, model `HEALTH_AI_MODEL`). Input is the error text, screen, code, field, device and code trace
 * only: never ids, emails or anything people typed.
 */
import Anthropic from "@anthropic-ai/sdk";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { appErrors, errorIssues } from "../db/schema";
import { parsePriority, ruleExplanation, type IssueExplanation } from "@/lib/error-rules";
import { shortDevice } from "./health";

const MODEL = () => process.env.HEALTH_AI_MODEL || "claude-opus-5-5";
export const explainConfigured = () => !!process.env.ANTHROPIC_API_KEY;

let client: Anthropic | null = null;

const SYSTEM = `You explain production errors from crowdpick.ai to its two non-technical founders and give their developer a fix.
The app: a mobile-first Next.js 15 (App Router, React 19) web app on Vercel with Postgres (Drizzle). People vote on "battles"
(two options, tap or swipe) in the Vote deck (/vote), post questions (/post, /post/quick), view results (/b/[slug]), ask an AI
advisor called Pickbot (/ask), sign in with an email code, and use You/Settings/Messages. Every API route goes through one
handler; zod validates request bodies ("Request refused" = the server rejected a request, usually zod validation or a 5xx).
"Screen crashed" = an uncaught browser error, "Script error" = an unhandled promise rejection, "Error shown" = a red error
message people saw, "Request failed" = a network failure or a request slower than 8 seconds.

Write plain, friendly English for the founders in "what", "impact" and "priority". Be concrete and short: no jargon in
"what" and "impact". "fix" is for the developer: name the likely file or area and the change, in 1 to 3 short steps.
If the error comes from a browser extension, crypto wallet, in-app browser (Instagram, TikTok, X) or another third-party
script, or is an expected message (wrong code typed, rate limit), say so and use priority "not_a_bug".
Priority: "now" = blocks voting, posting, sign-in or Pickbot for real people, or many people hit it; "soon" = a real bug
with a workaround or few people; "later" = cosmetic or rare; "not_a_bug" = nothing for us to fix. If unsure, say what to check.`;

const SCHEMA = {
  type: "object",
  properties: {
    priority: { type: "string", enum: ["now", "soon", "later", "not_a_bug"] },
    what: { type: "string", description: "One or two sentences: what the person ran into." },
    cause: { type: "string", description: "Why it most likely happens." },
    fix: { type: "string", description: "How to fix it, for the developer, 1-3 short steps." },
    impact: { type: "string", description: "Who it hits and how badly." },
  },
  required: ["priority", "what", "cause", "fix", "impact"],
  additionalProperties: false,
} as const;

/** The explanation for one problem: saved one, else rule, else Claude (then saved). `refresh` asks again. */
export async function explainIssue(fp: string, opts: { refresh?: boolean } = {}): Promise<IssueExplanation | null> {
  const [issue] = await db.select().from(errorIssues).where(eq(errorIssues.fingerprint, fp)).limit(1);
  if (!issue) return null;
  if (issue.explain && !opts.refresh) return issue.explain as IssueExplanation;
  const rows = await db.select().from(appErrors).where(eq(appErrors.fingerprint, fp)).orderBy(desc(appErrors.createdAt)).limit(30);
  const metas = rows.map((r) => (r.meta ?? {}) as Record<string, unknown>);
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const stack = metas.map((m) => str(m.stack)).find(Boolean) ?? null;
  const rule = ruleExplanation({ title: issue.title, stack });
  if (rule) {
    await db.update(errorIssues).set({ explain: rule }).where(eq(errorIssues.fingerprint, fp));
    return rule;
  }
  if (!explainConfigured()) return null;

  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].slice(0, 5);
  const people = new Set(rows.map((r) => r.userId ?? r.deviceId ?? r.id)).size;
  const facts = [
    `Problem: ${issue.title}`,
    `Where: ${issue.source === "server" ? "server API route" : "browser"} ${issue.path ?? ""}`,
    `Happened ${issue.count} times in total; ${rows.length} recent occurrences from ${people} different people; first seen ${issue.firstSeen.toISOString()}, last ${issue.lastSeen.toISOString()}.`,
    `Codes: ${uniq(rows.map((r) => [r.code, r.status].filter(Boolean).join(" "))).join(", ") || "none"}`,
    `Screens people were on: ${uniq(metas.map((m) => str(m.page))).join(", ") || issue.path || "unknown"}`,
    `Fields: ${uniq(metas.map((m) => str(m.field))).join(", ") || "none"}`,
    `Script file: ${uniq(metas.map((m) => str(m.src))).join(", ") || "n/a"}`,
    `Devices: ${uniq(metas.map((m) => (str(m.ua) ? shortDevice(m.ua as string) : null))).join(", ") || "unknown"}`,
    `Releases: ${uniq(rows.map((r) => r.release)).join(", ") || "unknown"}`,
    stack ? `Code trace (latest):\n${stack.slice(0, 1500)}` : "No code trace.",
  ].join("\n");

  try {
    client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const msg = await client.messages.create({
      model: MODEL(),
      max_tokens: 2000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: facts }],
    });
    if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return null;
    const text = msg.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const raw = JSON.parse(text) as Record<string, unknown>;
    const s = (v: unknown) => String(v ?? "").slice(0, 900);
    const out: IssueExplanation = {
      priority: parsePriority(raw.priority),
      what: s(raw.what),
      cause: s(raw.cause),
      fix: s(raw.fix),
      impact: s(raw.impact),
      by: "ai",
      model: msg.model,
      at: new Date().toISOString(),
    };
    await db.update(errorIssues).set({ explain: out }).where(eq(errorIssues.fingerprint, fp));
    return out;
  } catch (err) {
    console.error("[health] explain failed", err);
    return null;
  }
}

/** "Explain all": every open problem without an explanation yet, most-hit first, a few at a time. */
export async function explainMissing(limit = 25): Promise<number> {
  const rows = await db.execute<{ fingerprint: string }>(sql`
    SELECT fingerprint FROM error_issue WHERE explain IS NULL AND status <> 'IGNORE' ORDER BY last_seen DESC LIMIT ${limit}`);
  let done = 0;
  const list = [...rows];
  for (let i = 0; i < list.length; i += 4) {
    const got = await Promise.all(list.slice(i, i + 4).map((r) => explainIssue(r.fingerprint).catch(() => null)));
    done += got.filter(Boolean).length;
  }
  return done;
}
