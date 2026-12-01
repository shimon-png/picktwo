import { eq } from "drizzle-orm";
import { db } from "../db";
import { appConfig } from "../db/schema";
import { normalizeLayout, type BrainLayout } from "@/lib/brain-layout";

const KEY = "brain_layout";

/** The shared Brain top-screen order (same for every admin). */
export async function getBrainLayout(): Promise<BrainLayout & { by?: string; at?: string }> {
  const [row] = await db.select().from(appConfig).where(eq(appConfig.key, KEY));
  const v = (row?.value ?? {}) as { by?: unknown };
  return { ...normalizeLayout(row?.value), by: typeof v.by === "string" ? v.by : undefined, at: row?.updatedAt?.toISOString() };
}

export async function setBrainLayout(raw: unknown, by: string) {
  const value = { ...normalizeLayout(raw), by };
  await db
    .insert(appConfig)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: appConfig.key, set: { value, updatedAt: new Date() } });
  return value;
}
