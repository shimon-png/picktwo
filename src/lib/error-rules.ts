/**
 * Health tab rules (Alex, Nov 30 2026; plan doc "Crowd Pick: error alerts, health tab and heat maps"). Pure.
 * Which errors we keep, how they group into one problem (fingerprint) and when admins get pinged.
 */

export type ErrorSource = "server" | "client";
export type ErrorKind = "api" | "crash" | "promise" | "toast" | "fetch";

/**
 * Server API errors worth recording. 5xx always; validation (400) because a schema refusing a normal request is
 * how bugs look (e.g. "Number must be less than or equal to 3600000" on a vote). Expected flow answers
 * (sign up first, rate limited, voting closed, not found, post first…) are not errors.
 */
export function shouldRecordServer(status: number, code: string | null): boolean {
  if (status >= 500) return true;
  return code === "VALIDATION";
}

/** Messages people see as normal flow, even when shown as a red toast. */
const FLOW_CODES = new Set(["SIGNUP_REQUIRED", "RATE_LIMITED", "VOTING_CLOSED", "POST_REQUIRED", "EMAIL_REQUIRED", "LOOPS_OPEN", "LIMIT_REACHED", "UNAUTHORIZED", "NOT_FOUND", "INSUFFICIENT_POINTS", "BLOCKED_WORDS", "OWN_BATTLE"]);
export function isFlowCode(code: string | null | undefined): boolean {
  return !!code && FLOW_CODES.has(code);
}

/** Cut and clean a message: one line, ≤ 300 characters, ids/emails/long tokens masked so they group. */
export function cleanMessage(raw: unknown): string {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/\b(?=[A-Za-z0-9_-]{16,}\b)(?=[^\s]*\d)[A-Za-z0-9_-]+\b/g, "<id>")
    // Ids inside API paths ("POST /api/battles/mCfN0GFG/vote"): one problem, not one per battle (Dec 1 2026).
    // Only id-looking segments (a digit, a capital or "_"), so /api/me/paused-notices stays itself (Dec 2 2026: every
    // /api/me/… route showed up as one "/api/me/[id]" problem).
    .replace(/(\/api\/[a-z-]+\/)(?=[A-Za-z0-9_-]*[0-9A-Z_])[A-Za-z0-9_-]{4,40}(?=\/|\s|$)/g, "$1[id]")
    .slice(0, 300) || "(no message)";
}

/** Path without query, ids collapsed so /b/abc123 and /b/xyz789 are one screen. */
export function screenOf(path: string | null | undefined): string {
  if (!path) return "";
  let p = path.split(/[?#]/)[0] || "/";
  try {
    if (/^https?:\/\//.test(p)) p = new URL(p).pathname;
  } catch {}
  return p
    .split("/")
    .map((seg, i) => {
      if (i === 0 || !seg) return seg;
      const prev = p.split("/")[i - 1];
      if (["b", "u", "ask", "messages", "person", "list", "go", "e"].includes(prev) && seg !== "questions") return "[id]";
      return /\d/.test(seg) && seg.length >= 6 ? "[id]" : seg;
    })
    .join("/")
    .slice(0, 120);
}

/** One problem = same source, kind, code, cleaned message and screen. Short stable hash (FNV-1a, hex). */
export function fingerprint(e: { source: ErrorSource; kind: ErrorKind; code?: string | null; message: string; path?: string | null }): string {
  const key = [e.source, e.kind, e.code ?? "", cleanMessage(e.message), screenOf(e.path)].join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export const SPIKE_PEOPLE = 5;
export const SPIKE_WINDOW_MIN = 15;
export const ALERT_COOLDOWN_MIN = 60;

export type AlertReason = "new" | "reopened" | "spike" | null;

/**
 * Should this occurrence ping admins? New problem → yes. A problem marked Fixed that shows up again → yes
 * (it reopens). SPIKE_PEOPLE+ different people in SPIKE_WINDOW_MIN minutes → yes. Never more than once per
 * ALERT_COOLDOWN_MIN per problem (except the first). Ignored problems never alert.
 */
export function alertReason(issue: { isNew: boolean; status: string; lastAlertAt: Date | null }, peopleInWindow: number, now: Date): AlertReason {
  if (issue.isNew) return "new";
  if (issue.status === "IGNORE") return null;
  const cooled = !issue.lastAlertAt || now.getTime() - issue.lastAlertAt.getTime() >= ALERT_COOLDOWN_MIN * 60_000;
  if (issue.status === "FIXED") return "reopened";
  if (peopleInWindow >= SPIKE_PEOPLE && cooled) return "spike";
  return null;
}

export function alertTitle(reason: Exclude<AlertReason, null>, people: number): string {
  if (reason === "new") return "New error on crowdpick";
  if (reason === "reopened") return "A fixed error came back";
  return `Error spike: ${people} people in ${SPIKE_WINDOW_MIN} min`;
}

/** Badge for a tile: today vs the 7-day daily average. */
export function trendBadge(today: number, avg7: number): "normal" | "rising" | "spiking" {
  if (today <= Math.max(2, avg7 * 1.25)) return "normal";
  if (today >= Math.max(10, avg7 * 3)) return "spiking";
  return "rising";
}

/**
 * Not our bug (Alex, Dec 1 2026: "why is there an ethereum reference?"). In-app browsers, crypto wallets, password
 * managers and extensions inject their own scripts into every page; when those break they fire window errors that
 * look like ours. Matched on the message or the code trace. The user sees nothing: our screen keeps working.
 */
const THIRD_PARTY = [
  /\bethereum\b/i, /\bselectedAddress\b/, /\bisMetaMask\b/, /\bweb3\b/i, /\btronWeb\b/i, /\bsolana\b/i, /\bphantom\b/i, /\bkeplr\b/i, /\bokxwallet\b/i, /\btrustwallet\b/i,
  /__gCrWeb/, /webkit\.messageHandlers/i, /_AutofillCallbackHandler/, /__firefox__/, /instantSearchSDKJSBridge/i, /WeixinJSBridge/,
  /zaloJSV2/, /\bjsbridge\b/i, /Can't find variable: (gmo|CONFIG|_pcmBridgeCallbackHandler|bytedance)/i, /\bbytedance:\/\//i,
  /(chrome|moz|safari(-web)?)-extension:\/\//i, /ResizeObserver loop/i,
  // Browser extensions' own messaging (Safari / Chrome web extensions; Shimon, Dec 1 2026): never our code.
  /\bruntime\.(sendMessage|connect)\b/, /\b(chrome|browser)\.runtime\b/, /Extension context invalidated/i,
  // Safari hides extension scripts behind webkit-masked-url://hidden/ (Dec 2 2026: "response.innerHTML" on /vote).
  /webkit-masked-url:/i,
  // Microsoft's link scanners (Outlook / Defender Safe Links, Bing previews) open emailed links in a WebView that throws this.
  /Object Not Found Matching Id:\d+/,
];
export function isThirdPartyNoise(message: string | null | undefined, stack?: string | null): boolean {
  const text = `${message ?? ""}\n${stack ?? ""}`;
  return THIRD_PARTY.some((re) => re.test(text));
}

/** The swear filter doing its job ("Please keep it friendly…"): the person is told why, nothing is broken. */
export function isExpectedBlock(message: string | null | undefined): boolean {
  return /keep it friendly/i.test(message ?? "");
}

/** Errors we never record or show: third-party scripts and the swear filter. */
export function isNotOurBug(message: string | null | undefined, stack?: string | null): boolean {
  return isThirdPartyNoise(message, stack) || isExpectedBlock(message);
}

/** AI (or rule) explanation of one problem on the Health tab (Alex, Dec 1 2026). */
export type FixPriority = "now" | "soon" | "later" | "not_a_bug";
export type IssueExplanation = {
  priority: FixPriority;
  /** One line: what the person ran into, in plain words. */
  what: string;
  /** Why it happens. */
  cause: string;
  /** How to fix it (steps for a developer). */
  fix: string;
  /** Who it hits and how badly. */
  impact: string;
  by: "ai" | "rule";
  model?: string;
  at: string;
};

export const PRIORITY_LABEL: Record<FixPriority, string> = { now: "Fix now", soon: "Fix soon", later: "Fix later", not_a_bug: "Not a bug" };
const PRIORITY_RANK: Record<FixPriority, number> = { now: 0, soon: 1, later: 3, not_a_bug: 4 };
/** Sort key: Fix now first, then Fix soon, then not explained yet, then Fix later, then Not a bug. */
export function priorityRank(p: FixPriority | null | undefined): number {
  return p ? PRIORITY_RANK[p] : 2;
}

export function parsePriority(v: unknown): FixPriority {
  return v === "now" || v === "soon" || v === "later" || v === "not_a_bug" ? v : "soon";
}

/** Known problems explained without AI (free, instant, always the same answer). */
export function ruleExplanation(issue: { title: string; stack?: string | null }, now = new Date()): IssueExplanation | null {
  const at = now.toISOString();
  if (isThirdPartyNoise(issue.title, issue.stack)) {
    const wallet = /ethereum|web3|tronWeb|solana|phantom|wallet/i.test(`${issue.title} ${issue.stack ?? ""}`);
    return {
      priority: "not_a_bug",
      what: wallet
        ? "A crypto wallet's script broke inside the person's browser. Crowd Pick has no crypto code."
        : "A script added by the person's browser, app or extension broke. It isn't Crowd Pick's code.",
      cause: wallet
        ? "Wallet apps (Coinbase, MetaMask, Trust…) and some in-app browsers inject a script into every page they open that sets window.ethereum. When that script fails, the browser reports it as a page error, so our capture saw it."
        : "In-app browsers (Instagram, TikTok, X…), password managers and extensions inject their own scripts. Their errors show up as page errors.",
      fix: "Nothing to fix. The Health tab now filters these out automatically, so they stop counting as errors.",
      impact: "None. The screen kept working; the person never saw a crash.",
      by: "rule",
      at,
    };
  }
  if (/^Network error: /.test(issue.title)) {
    return {
      priority: "later",
      what: "A request from someone's phone or browser never reached our server (here: " + issue.title.replace(/^Network error: /, "") + ").",
      cause: "Almost always the visitor's connection: weak mobile signal, switching between Wi-Fi and cellular, or the app pausing mid-request. Our server never saw it, so nothing broke on our side.",
      fix: "Nothing to fix for a single one; the person can tap again. If many people hit it at once (an alert says \"Error spike\"), check Vercel's status and the Health tab's \"after each release\" for a bad deploy.",
      impact: "That one action (for a vote, the vote) didn't save; the person can retry.",
      by: "rule",
      at,
    };
  }
  if (isExpectedBlock(issue.title)) {
    return {
      priority: "not_a_bug",
      what: "Someone typed a swear word or slur, and the friendly-language filter stopped the post or message.",
      cause: "The profanity filter (obscenity library) blocked the text and showed \"Please keep it friendly\". That's the filter working, not a bug.",
      fix: "Nothing to fix. It no longer counts as an error. If people say normal words are being blocked, we can whitelist those words.",
      impact: "The person is told why and can rephrase.",
      by: "rule",
      at,
    };
  }
  return null;
}

/**
 * The page's own data stream from our server was cut off midway (Dec 6 2026: "Connection closed." on the home page,
 * Windows/Chrome). React throws this when the RSC stream ends early: flaky Wi-Fi, laptop lid, leaving mid-load.
 * Not a code bug; the error page reloads once and it's recorded as a network blip (spike-only alerts).
 */
export function isDroppedStream(message: string | null | undefined): boolean {
  return /^(Connection closed\.?|Failed to fetch RSC payload\b.*)$/i.test((message ?? "").trim());
}

/** What people see when a request never reached us (instead of Safari's "Load failed" / Chrome's "Failed to fetch"). */
export const NETWORK_MESSAGE = "Connection lost. Check your signal and tap again.";

/**
 * Safe to send again after a network failure (Dec 2 2026): reads, and votes / skips, which the server treats as
 * idempotent (one vote row per person and battle; the same pick again changes nothing). Never posts, messages or
 * anything else that could be created twice.
 */
export function isRetryable(method: string, path: string): boolean {
  if (method.toUpperCase() === "GET") return true;
  return method.toUpperCase() === "POST" && /^\/api\/battles\/[^/?]+\/(vote|skip)(\?|$)/.test(path);
}

/** What people call each field, for plain validation messages. */
const FIELD_NAMES: Record<string, string> = {
  title: "Your question",
  context: "Your story",
  label: "Each answer",
  description: "The line under an answer",
  reason: "Your reason",
  text: "Your message",
  handle: "Your username",
  username: "Your username",
  name: "Your name",
  bio: "Your bio",
};

/**
 * zod's built-in messages ("String must contain at least 3 character(s)") are developer talk. People see a plain line
 * naming the field instead (Health, Dec 5 2026: a battle edit with a 2-letter title showed the raw zod text).
 * Messages we wrote ourselves pass through untouched.
 */
export function friendlyValidation(issue: { message?: string; path?: readonly unknown[] } | undefined): string {
  const raw = issue?.message ?? "";
  const key = [...(issue?.path ?? [])].reverse().find((p) => typeof p === "string") as string | undefined;
  const field = (key && FIELD_NAMES[key]) || "That";
  let m: RegExpMatchArray | null;
  if ((m = raw.match(/^String must contain at least (\d+) character/))) return `${field} needs at least ${m[1]} character${m[1] === "1" ? "" : "s"}.`;
  if ((m = raw.match(/^String must contain at most (\d+) character/))) return `${field} can be at most ${m[1]} characters.`;
  if (raw === "Required") return `${field} is missing.`;
  if (raw === "Invalid url") return "That doesn't look like a web link. Paste the full address, like amazon.com/…";
  if (/^(Expected .+, received .+|Invalid (input|enum value|type).*)$/.test(raw) || !raw) return "Something in that didn't look right. Check it and try again.";
  return raw;
}
