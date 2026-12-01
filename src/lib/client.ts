"use client";
import { reportError } from "@/lib/report-error";

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = opts.method ?? (opts.body || opts.form ? "POST" : "GET");
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    });
  } catch (e) {
    // Health tab: the request never reached us (offline, timeout, blocked).
    // Not a bug: offline, the request was cancelled, or the app went to the background mid-request.
    const away = typeof document !== "undefined" && document.visibilityState === "hidden";
    const aborted = e instanceof DOMException && e.name === "AbortError";
    if ((typeof navigator === "undefined" || navigator.onLine !== false) && !away && !aborted) reportError("fetch", `Network error: ${method} ${apiRoute(path)}`, { code: "NETWORK" });
    throw e;
  }
  const ms = Date.now() - started;
  // Slow = someone waited. Admin tools, Pickbot (AI) and the prefetched "people like you" questions run in the background.
  if (ms > 8000 && !/^\/api\/(admin|pickbot|asking)\b/.test(path)) reportError("fetch", `Slow request (over 8s): ${method} ${apiRoute(path)}`, { code: "SLOW", meta: { ms } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error?.code ?? "ERROR", data?.error?.message ?? "Something went wrong", res.status);
  return data as T;
}

// --- tiny event bus for toasts + priority balance updates ---
export type Toast = { id: number; text: string; tone?: "default" | "pp" | "error" | "ok" };

/** An API path without query and with ids collapsed, for grouping errors. */
function apiRoute(path: string) {
  // Any 6+ character segment with a digit is an id (slugs like "mCfN0GFG" too, wherever the digit is).
  return path.split("?")[0].replace(/\/(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{6,}(?=\/|$)/g, "/[id]").slice(0, 100);
}

export function toast(text: string, tone: Toast["tone"] = "default") {
  // Health tab: every red error toast people see (app strings only).
  if (tone === "error") reportError("toast", text);
  window.dispatchEvent(new CustomEvent("pt:toast", { detail: { id: Date.now() + Math.random(), text, tone } }));
}

export function setPP(balance: number | null | undefined) {
  if (typeof balance === "number") window.dispatchEvent(new CustomEvent("pt:pp", { detail: balance }));
}

/** Resize an image client-side to max 1600px JPEG (PRD B-2). */
export async function resizeImage(file: File, max = 1600, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", quality));
}

export async function uploadImage(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error("That image is over 10 MB — please pick a smaller one");
  const blob = await resizeImage(file);
  const form = new FormData();
  form.append("file", new File([blob], "image.jpg", { type: blob.type || "image/jpeg" }));
  const { url } = await api<{ url: string }>("/api/upload", { form });
  return url;
}

/** Centre-crop to a square and scale to `size` px JPEG (profile photos). */
export async function cropSquare(file: File, size = 512, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("Couldn’t read that image — try a JPG or PNG");
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(size, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn’t process that image"))), "image/jpeg", quality));
}
