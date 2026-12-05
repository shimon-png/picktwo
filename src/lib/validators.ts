import { TOPIC_IDS } from "./topics";
import { REPORT_REASON_IDS } from "@/server/services/safety";
import { z } from "zod";
import { LINK_MESSAGE, normalizeLink } from "./links";
import { AGE_RANGE_IDS, KID_AGE_IDS, KIDS_STATUS_IDS, SEX_IDS, TITLE_MAX } from "./constants";

// "amazon.com/…" gets https:// added (normalizeLink); anything that still isn't a web link is refused with a plain line.
const optionalUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() ? normalizeLink(v) ?? v.trim() : v),
  z
    .string()
    .max(2000)
    .refine((u) => normalizeLink(u) === u, LINK_MESSAGE)
    .optional()
    .or(z.literal("").transform(() => undefined)),
);

const imageRef = z
  .string()
  .max(2_000_000)
  .refine((s) => s.startsWith("https://") || s.startsWith("data:image/") || s.startsWith("/"), "Invalid image")
  .optional()
  .or(z.literal("").transform(() => undefined));

export const optionInput = z.object({
  label: z.string().trim().min(1, "Give this option a name").max(60),
  description: z.string().trim().max(140).optional(),
  imageUrl: imageRef,
  url: optionalUrl,
  urlTitle: z.string().max(300).optional(),
  urlImage: z.string().max(2000).optional(),
  priceCents: z.number().int().min(0).max(100_000_000).optional().nullable(),
  currency: z.string().max(5).optional().nullable(),
});

export const createBattleInput = z.object({
  title: z.string().trim().min(3).max(TITLE_MAX),
  context: z.string().trim().max(280).optional().default(""),
  tags: z
    .object({
      kidAge: z.array(z.enum(KID_AGE_IDS)).max(5).optional(),
      recipient: z.string().max(30).optional(),
      budget: z.string().max(30).optional(),
      occasion: z.string().max(30).optional(),
      /** The poster's own topic pick (lib/topics.ts); wins over the AI theme for the Vote deck topics. */
      topic: z.enum(TOPIC_IDS as [string, ...string[]]).optional(),
      target: z
        .object({
          zips: z.array(z.string().trim().max(10)).max(20).optional(),
          parents: z.enum(["YES", "NO"]).optional(),
          kidAges: z.array(z.enum(KID_AGE_IDS)).max(5).optional(),
          ageRanges: z.array(z.enum(AGE_RANGE_IDS)).max(6).optional(),
          sexes: z.array(z.enum(["MALE", "FEMALE"])).max(2).optional(),
        })
        .optional(),
    })
    .default({}),
  visibility: z.enum(["PUBLIC", "LINK_ONLY", "FRIENDS"]).default("PUBLIC"),
  /** Longer requests (old drafts, cached clients) are cut to 5 days rather than refused; createBattle also clamps to maxBattleHours. */
  deadlineHours: z
    .number()
    .min(1)
    .transform((h) => Math.min(h, 24 * 5)),
  /** Ignored: data use follows the author's account setting (Settings → Data & privacy). */
  dataConsent: z.boolean().optional(),
  options: z.tuple([optionInput, optionInput]),
  /** "Post anonymously" (lib/anon.ts): shown as "Anonymous" to everyone but the poster. */
  anonymous: z.boolean().optional(),
  /** Admin only: publish under this username (created if it doesn't exist). */
  postAs: z
    .string()
    .trim()
    .toLowerCase()
    .transform((s) => s.replace(/^@/, ""))
    .pipe(z.string().regex(/^[a-z0-9_]{3,20}$/, "Username: 3–20 letters, numbers or underscores"))
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
export type CreateBattleInput = z.infer<typeof createBattleInput>;

/** How long a card was on screen before the pick, clamped to 0 to 1 hour (a tab left open overnight still votes). */
export const DWELL_MAX_MS = 3_600_000;
const dwell = z
  .number()
  .finite()
  .transform((n) => Math.min(DWELL_MAX_MS, Math.max(0, Math.round(n))));

/**
 * Vote body. Only `side` can refuse a vote: everything else is analytics context, so a bad or out-of-range value is
 * clamped or dropped (`.catch`) instead of showing the voter a validation error.
 */
export const voteInput = z.object({
  side: z.enum(["A", "B"]),
  reason: z.string().trim().max(140).optional(),
  dwellMs: dwell.optional().catch(undefined),
  source: z.enum(["link", "feed", "profile", "home", "discover", "search", "pickbot", "asking"]).optional().catch(undefined),
  /** Data-brain context (docs/brain/data-dictionary.md): how the pick was made and where in the deck. */
  meta: z
    .object({
      method: z.enum(["tap", "swipe", "key", "button"]).optional().catch(undefined),
      pos: z.number().int().min(0).max(100_000).optional().catch(undefined),
      sessionId: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/).optional().catch(undefined),
      /** Topics A/B test: the deck topic the vote was made on ("mix" or a lib/topics.ts id). */
      topic: z.enum(["mix", ...TOPIC_IDS] as [string, ...string[]]).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/** Event names the browser may log through POST /api/events. Keep docs/brain/data-dictionary.md in sync. */
export const CLIENT_EVENTS = ["session_start", "page_view", "card_shown", "hero_shown", "signup_gate_shown", "signup_gate_closed", "device_hints", "about_card_shown", "taste_shared", "engaged", "home_click", "profile_bar_tap", "pickbot_promo_shown", "pickbot_promo_tap", "pickbot_promo_dismissed", "post_gate_shown", "post_gate_tap", "post_gate_form_shown", "post_notify_shown", "email_gate_shown", "mind_card_shown", "mind_nudge_shown", "mind_nudge_tap", "mind_nudge_dismissed", "asking_shown", "asking_tap", "asking_voted", "asking_signup_tap", "asking_dismissed", "deck_empty", "topic_bar_shown", "topic_selected", "topic_picker_shown", "topic_picker_skipped", "topic_streak_shown", "topic_streak_tap", "topic_streak_dismissed", "topic_empty", "topic_empty_tap", "topic_gate_shown"] as const;
export type ClientEventName = (typeof CLIENT_EVENTS)[number];
const safeId = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/);
export const clientEventsInput = z.object({
  events: z
    .array(
      z.object({
        id: safeId,
        name: z.enum(CLIENT_EVENTS),
        at: z.number().int().min(0).max(4_102_444_800_000),
        sessionId: safeId,
        seq: z.number().int().min(0).max(10_000_000),
        props: z.record(z.unknown()).refine((p) => JSON.stringify(p).length <= 2000, "props too large"),
      }),
    )
    .min(1)
    .max(50),
});

export const reasonInput = z.object({ reason: z.string().trim().max(140) });

export const outcomeInput = z
  .object({
    chosen: z.enum(["A", "B", "NEITHER"]),
    thumb: z.enum(["UP", "DOWN"]).optional().nullable(),
    note: z.string().trim().max(280).optional(),
    photoUrl: imageRef,
  });

/** US ZIP (12345 / 12345-6789) or a general postal code (3–10 letters, digits, spaces, dashes). */
export const ZIP_RE = /^(\d{5}(-\d{4})?|[A-Z0-9][A-Z0-9 -]{1,8}[A-Z0-9])$/;

/** A real-looking ZIP / postal code (existence is checked by lookupZip on the server). */
export const zipField = z.string().trim().toUpperCase().regex(ZIP_RE, "Enter a valid ZIP / postal code");

export const profileInput = z.object({
  name: z.string().trim().min(1).max(50),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "3–20 letters, numbers or underscores"),
  bio: z.string().trim().max(160).optional().default(""),
  isAdultConfirmed: z.literal(true, { errorMap: () => ({ message: "You must be 18 or older" }) }),
  kidsStatus: z.enum(KIDS_STATUS_IDS).nullable().optional(),
  relationship: z.enum(["SINGLE", "MARRIED", "DATING"]).nullable().optional(),
  housing: z.enum(["RENT", "OWN", "FAMILY"]).nullable().optional(),
  workStatus: z.enum(["STUDENT", "WORKING", "BOTH", "NEITHER"]).nullable().optional(),
  kidAges: z.array(z.enum(KID_AGE_IDS)).default([]),
  // Optional since the one-tap sign-up (Nov 25 2026): blank = not answered (or cleared in Settings).
  zipCode: zipField.or(z.literal("")).optional(),
  sex: z.enum(SEX_IDS, { errorMap: () => ({ message: "Choose an option for sex" }) }).or(z.literal("")).optional(),
  ageRange: z.enum(AGE_RANGE_IDS, { errorMap: () => ({ message: "Choose your age range" }) }).or(z.literal("")).optional(),
  country: z.string().trim().max(60).optional().default(""),
  region: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  interests: z.array(z.string().max(30)).max(12).default([]),
  dataConsent: z.boolean().default(false),
});

export const messageInput = z.object({
  to: z.string().trim().min(1).max(40),
  body: z.string().trim().min(1, "Write a message first").max(1000, "Messages can be up to 1000 characters"),
});

export const messageReportInput = z.object({
  messageId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASON_IDS),
});

export const reportInput = z.object({
  targetType: z.enum(["BATTLE", "REASON", "USER"]),
  targetId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASON_IDS),
  details: z.string().max(500).optional(),
});

export const CONTACT_TOPICS = [
  { id: "question", label: "Question" },
  { id: "bug", label: "Report a problem" },
  { id: "account", label: "Account or privacy" },
  { id: "safety", label: "Safety concern" },
  { id: "feedback", label: "Feedback or idea" },
  { id: "other", label: "Something else" },
] as const;

export const contactInput = z.object({
  name: z.string().trim().max(80).optional().or(z.literal("").transform(() => undefined)),
  email: z.string().trim().toLowerCase().email("Please enter a valid email so we can reply").max(254),
  topic: z.enum(CONTACT_TOPICS.map((t) => t.id) as [string, ...string[]]),
  message: z.string().trim().min(10, "Please tell us a bit more (10+ characters)").max(4000),
  pageUrl: z.string().max(500).optional(),
  // Honeypot: real people never see or fill this field.
  website: z.string().max(200).optional(),
  // ms since the form rendered; bots submit instantly.
  elapsedMs: z.number().int().nonnegative().optional(),
});
