import { headers } from "next/headers";
import { after } from "next/server";
import { errorResponse } from "./errors";
import { shouldRecordServer } from "@/lib/error-rules";

type Ctx<P> = { params: Promise<P> };

/** Wraps a route handler with uniform error handling (PRD 11.2). */
export function handler<P = Record<string, string>>(fn: (req: Request, ctx: Ctx<P>) => Promise<Response | object | void>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      const out = await fn(req, ctx);
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true });
    } catch (e) {
      const res = errorResponse(e);
      captureServerError(req, res, e);
      return res;
    }
  };
}

/** Health tab: save API failures worth fixing (5xx, validation) after the response is sent. Never throws. */
function captureServerError(req: Request, res: Response, e: unknown) {
  try {
    const status = res.status;
    const code = e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string" ? (e as { code: string }).code : status >= 500 ? "INTERNAL" : e && typeof e === "object" && "issues" in e ? "VALIDATION" : null;
    // Swear filter: not an error, but counted on the Health tab (Alex, Dec 1 2026: "keep counting that").
    if (code === "BLOCKED_WORDS") {
      const route = new URL(req.url).pathname;
      const page = req.headers.get("referer");
      after(async () => {
        const [{ track }, { getViewer }] = await Promise.all([import("./analytics"), import("./viewer")]);
        const viewer = await getViewer().catch(() => ({ user: null, deviceId: null }));
        let from: string | null = null;
        try {
          from = page ? new URL(page).pathname : null;
        } catch {}
        track("words_blocked", { route, page: from }, { userId: viewer.user?.id ?? null, deviceId: viewer.deviceId ?? null });
      });
      return;
    }
    if (!shouldRecordServer(status, code)) return;
    const message = status >= 500 ? (e instanceof Error ? e.message : String(e)) : e && typeof e === "object" && "issues" in e ? ((e as { issues: { message: string; path?: unknown[] }[] }).issues[0]?.message ?? "Invalid input") : (e as Error)?.message ?? "";
    const field = e && typeof e === "object" && "issues" in e ? ((e as { issues: { path?: unknown[] }[] }).issues[0]?.path ?? []).join(".") : undefined;
    const route = new URL(req.url).pathname;
    const page = (() => {
      try {
        const r = req.headers.get("referer");
        return r ? new URL(r).pathname : null;
      } catch {
        return null;
      }
    })();
    const stack = status >= 500 && e instanceof Error ? e.stack?.split("\n").slice(0, 6).join("\n").slice(0, 1200) : undefined;
    after(async () => {
      const [{ recordError }, { getViewer }] = await Promise.all([import("./services/errors"), import("./viewer")]);
      const viewer = await getViewer().catch(() => ({ user: null, deviceId: null }));
      await recordError({
        source: "server",
        kind: "api",
        code,
        status,
        message,
        path: route,
        userId: viewer.user?.id ?? null,
        deviceId: viewer.deviceId ?? null,
        meta: { method: req.method, page, field, stack },
      });
    });
  } catch {}
}

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export async function json<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}
