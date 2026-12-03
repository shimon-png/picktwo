/**
 * Fresh battles test (Shimon, Dec 3 2026; rules in lib/fresh.ts): Claude's guess at a new battle's split, made right
 * after posting for battles in the "on" group and stored in `battle.tags.prediction`. Shown to the poster and to voters,
 * labelled as a guess, until real votes reach `freshTarget`. Errors never affect posting; no key = no guess.
 * `PICKBOT_FAKE_AI=true` (CI/e2e) stores a fixed 60.
 */
import Anthropic from "@anthropic-ai/sdk";
import { eq, sql } from "drizzle-orm";
import { db } from "../db";
import { battles, options } from "../db/schema";
import { isFreshOn, parsePrediction, type FreshInfo } from "@/lib/fresh";
import type { BattleTags } from "../db/schema";

const MODEL = () => process.env.FRESH_PREDICT_MODEL || "claude-haiku-5-5";
let client: Anthropic | null = null;

const SYSTEM = `You predict how strangers on a voting app will split on someone's two-option question.
The voters are mostly US adults aged 18-35, more women than men. Think about how people like that would honestly vote.
Reply with JSON only: {"a": <percent of voters who will pick option A, 5-95>}.`;

export async function predictBattle(battleId: string): Promise<void> {
  try {
    const [b] = await db.select({ title: battles.title, context: battles.context, tags: battles.tags }).from(battles).where(eq(battles.id, battleId));
    if (!b || !isFreshOn(b.tags) || b.tags?.prediction) return;
    let a: number | null = null;
    let model = MODEL();
    if (process.env.PICKBOT_FAKE_AI === "true") {
      a = 60;
      model = "fake";
    } else {
      if (!process.env.ANTHROPIC_API_KEY) return;
      const opts = await db.select({ side: options.side, label: options.label, description: options.description }).from(options).where(eq(options.battleId, battleId));
      const line = (s: "A" | "B") => {
        const o = opts.find((x) => x.side === s);
        return `Option ${s}: ${o?.label ?? s}${o?.description ? ` (${o.description})` : ""}`;
      };
      client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const msg = await client.messages.create(
        {
          model,
          max_tokens: 50,
          system: SYSTEM,
          messages: [{ role: "user", content: [`Question: ${b.title}`, b.context ? `Details: ${b.context}` : "", line("A"), line("B")].filter(Boolean).join("\n") }],
        },
        { timeout: 20_000 },
      );
      const t = msg.content.find((x): x is Anthropic.TextBlock => x.type === "text")?.text ?? "";
      const m = t.match(/\{[\s\S]*\}/);
      try {
        a = parsePrediction(m ? JSON.parse(m[0]) : t);
      } catch {
        a = parsePrediction(t.match(/\d+(\.\d+)?/)?.[0]);
      }
    }
    if (a == null) return;
    const prediction = { a, model, at: new Date().toISOString() };
    await db.execute(sql`UPDATE battle SET tags = COALESCE(tags, '{}'::jsonb) || jsonb_build_object('prediction', ${JSON.stringify(prediction)}::jsonb) WHERE id = ${battleId}`);
  } catch (e) {
    console.error("[fresh predict]", (e as Error).message);
  }
}

/** What the browser gets for a battle (null outside the "on" group). */
export function freshInfo(tags: BattleTags | null | undefined, target: number): FreshInfo | null {
  if (!isFreshOn(tags) || target <= 0) return null;
  const p = tags?.prediction;
  return { target, prediction: p && Number.isFinite(p.a) ? { a: p.a } : null };
}
