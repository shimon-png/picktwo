/**
 * Categories are no longer part of the product (no picker, filter or labels). The table and the
 * battle.category_id column remain for existing data; every new battle is stored as DEFAULT_CATEGORY_ID.
 * This list only seeds the category table (FK target).
 */
export const CATEGORIES = [
  { id: "gifts", name: "Gifts", emoji: "🎁", featured: true, sort: 1 },
  { id: "baby-names", name: "Baby names", emoji: "🍼", featured: false, sort: 2 },
  { id: "home-design", name: "Home & design", emoji: "🏡", featured: false, sort: 3 },
  { id: "what-to-wear", name: "What to wear", emoji: "👗", featured: false, sort: 4 },
  { id: "big-purchases", name: "Big purchases", emoji: "🛒", featured: false, sort: 5 },
  { id: "words", name: "Words that matter", emoji: "✍️", featured: false, sort: 6 },
  { id: "other", name: "Other", emoji: "✨", featured: false, sort: 7 },
] as const;
export const DEFAULT_CATEGORY_ID = "other";

/** `tone` maps to the colour pairs in globals.css (e.g. pink → bg-pink-soft text-pink). */
export type Tone = "pink" | "teal" | "green" | "violet" | "amber" | "blue" | "coral" | "neutral";
/** Static class strings so Tailwind can see them. */
export const TONE_CLASSES: Record<Tone, { soft: string; solid: string }> = {
  pink: { soft: "bg-pink-soft text-pink", solid: "bg-pink text-white" },
  teal: { soft: "bg-teal-soft text-teal", solid: "bg-teal text-white" },
  green: { soft: "bg-green-soft text-green", solid: "bg-green text-white" },
  violet: { soft: "bg-violet-soft text-violet", solid: "bg-violet text-white" },
  amber: { soft: "bg-amber-soft text-amber-700", solid: "bg-amber text-white" },
  blue: { soft: "bg-accent-900 text-accent", solid: "bg-accent text-white" },
  coral: { soft: "bg-b-soft text-b", solid: "bg-b text-white" },
  neutral: { soft: "bg-surface text-zinc-600", solid: "bg-zinc-700 text-white" },
};
export const AVATAR_TONES: Tone[] = ["pink", "teal", "green", "violet"];

export type CategoryId = (typeof CATEGORIES)[number]["id"];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]];
export const categoryById = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[6];

export const KID_AGES = [
  { id: "AGE_0_2", label: "0–2" },
  { id: "AGE_3_4", label: "3–4" },
  { id: "AGE_5_8", label: "5–8" },
  { id: "AGE_9_12", label: "9–12" },
  { id: "AGE_13_17", label: "13–17" },
] as const;
export const KID_AGE_IDS = ["AGE_0_2", "AGE_3_4", "AGE_5_8", "AGE_9_12", "AGE_13_17"] as const;
/** Required profile fields (the user's own sex and age range; ZIP is validated in validators.ts). */
export const SEX_OPTIONS = [
  { id: "MALE", label: "Male" },
  { id: "FEMALE", label: "Female" },
  { id: "UNDISCLOSED", label: "Prefer not to say" },
] as const;
export const SEX_IDS = ["MALE", "FEMALE", "UNDISCLOSED"] as const;
export const AGE_RANGES = [
  { id: "AGE_18_24", label: "18–24" },
  { id: "AGE_25_34", label: "25–34" },
  { id: "AGE_35_44", label: "35–44" },
  { id: "AGE_45_54", label: "45–54" },
  { id: "AGE_55_64", label: "55–64" },
  { id: "AGE_65_PLUS", label: "65+" },
] as const;
export const AGE_RANGE_IDS = ["AGE_18_24", "AGE_25_34", "AGE_35_44", "AGE_45_54", "AGE_55_64", "AGE_65_PLUS"] as const;
export const KIDS_STATUS_OPTIONS = [
  { id: "YES", label: "Yes" },
  { id: "NO", label: "No" },
  { id: "EXPECTING", label: "Expecting" },
  { id: "UNDISCLOSED", label: "Prefer not to say" },
] as const;
export const KIDS_STATUS_IDS = ["YES", "NO", "EXPECTING", "UNDISCLOSED"] as const;
export const kidAgeLabel = (id: string) => KID_AGES.find((k) => k.id === id)?.label ?? id;

export const RECIPIENTS = ["Child", "Partner", "Parent", "Friend", "Myself", "Other"] as const;
export const BUDGETS = ["Under $25", "$25–50", "$50–100", "$100–250", "$250+"] as const;
export const OCCASIONS = ["Birthday", "Holiday", "Wedding", "Interview", "Date", "Everyday", "Other"] as const;
export const INTERESTS = ["Gifts", "Fashion", "Home", "Tech", "Parenting", "Names", "Writing", "Cars", "Food"] as const;

export const DEADLINE_PRESETS = [
  { id: "1h", label: "1 hour", hours: 1 },
  { id: "3h", label: "3 hours", hours: 3 },
  { id: "24h", label: "24 hours", hours: 24 },
  { id: "3d", label: "3 days", hours: 72 },
  { id: "5d", label: "5 days", hours: 120 },
] as const;

/** Priority Queue economy defaults (PRD 5.3). Overridable via AppConfig table. */
export const ECONOMY_DEFAULTS = {
  starterPoints: 10,
  firstBattleBonus: 5,
  votePoints: 1,
  voteReasonBonus: 1,
  reasonMinChars: 15,
  dailyVotePointCap: 50,
  ownerHelpfulPoints: 3,
  ownerHelpfulMaxPerBattle: 3,
  loopClosedPoints: 10,
  loopClosedFastBonus: 5,
  loopClosedFastHours: 48,
  outcomeNotePoints: 2,
  outcomeNoteMinChars: 20,
  calledItPoints: 2,
  minVotesForLoop: 3,
  inviteBonus: 5,
  boostCost: 15,
  boostHours: 6,
  boostVotes: 25,
  openLoopGraceHours: 72,
  decayPercent: 10,
  decayInactiveDays: 30,
  decayFloor: 10,
  minDwellMs: 1500,
  burstWindowSec: 60,
  burstMaxVotes: 10,
  degenerateMinVotes: 30,
  degenerateRatio: 0.9,
  priorityCap: 200,
  /** Display tiers on the ⚡ meter: Normal below tierHighAt, High below tierTopAt, Top at/above. */
  tierHighAt: 20,
  tierTopAt: 40,
  /** Battles a signed-out visitor can vote on before the "Sign up to keep voting" gate (15 since Nov 25, Shimon; was 5). */
  guestVoteLimit: 15,
  /**
   * Sign-up gate A/B test (services/gate-test.ts): % of new signed-out browsers put in group B, where the gate is a
   * closable dialog and they can keep voting. Group A (control) is the hard gate. 0 = test off, everyone gets A.
   * Assignments are saved, so changing this only affects browsers seen after the change.
   */
  // Sign-up gate test closed Dec 4 2026: A (the wall) won on sign-ups, so everyone gets A. Above 0 restarts the test.
  gateTestPct: 0,
  /**
   * Topics in the Vote deck A/B test (services/topics-test.ts, Alex Nov 27 2026): % of new browsers put in the
   * "topics" group (chip row, "stay on Mix or get more specific?" card, streak card, topic sign-up nudges, homepage
   * topic tiles). The rest keep today's deck. 0 = test off, nobody new gets topics. Assignments are saved.
   */
  topicsTestPct: 50,
  /** Topics group: the "stay on Mix or get more specific?" card shows after this many picks in a deck visit (0 = off). */
  topicPickerAt: 6,
  /** Topics group: "N <topic> battles in a row, want only <topic>?" after this many same-topic votes in a row… */
  topicStreakRun: 3,
  /** …but only for someone who has used Skip at least this many times. */
  topicStreakSkips: 2,
  /** Topics group: a guest in a topic gets "You've judged N <topic> battles. Sign in to keep going." after this many votes in it (0 = off). */
  topicGateAt: 10,
  /**
   * About-you cards in the Vote deck (lib/about.ts): the vote number each question is first asked after (0 = off).
   * No account needed: sex, age, relationship, kids, education, home, race/ethnicity, party (Alex, Nov 25: ZIP is
   * no longer asked; it comes from the IP). With an account: work. The ZIP card stays off (0).
   */
  aboutSexAt: 2,
  aboutAgeAt: 4,
  aboutRelationshipAt: 7,
  aboutZipAt: 0,
  aboutKidsAt: 9,
  aboutEducationAt: 11,
  aboutHousingAt: 13,
  aboutRaceAt: 16,
  aboutPartyAt: 19,
  aboutWorkAt: 35,
  /** "People like you" result bar: smallest group (sex × age, else sex) shown, and how long the deck shows a result with it (ms). */
  likeYouMinVotes: 20,
  likeYouResultMs: 2200,
  /**
   * Brain "Before vs after": when a product change went live, New York time, as YYYYMMDDHHmm (that day is split
   * into a Before and an After row) or YYYYMMDD (that day counts as neither side). Default: the about-you go-live.
   */
  beforeAfterFrom: 202611251123,
  /**
   * Brain "Unit economics" assumptions (unit-economics-rules.ts), in US dollars. Ad CPM = $ per 1,000 ad views,
   * one ad every ueVotesPerAd votes; sponsored battles = ueSponsoredSharePct % of cards at ueSponsoredCpm $ per
   * 1,000 votes; ueSignupValue = $ a signed-up user brings in a year; ueLifetimeVisits 0 = use the measured visits
   * per visitor.
   */
  /** Unit economics counts everything from this New York day (YYYYMMDD) on, whatever window the Brain page shows. */
  ueFrom: 20261123,
  ueAdCpm: 4,
  ueVotesPerAd: 5,
  ueSponsoredSharePct: 10,
  ueSponsoredCpm: 20,
  ueSignupValue: 1.5,
  ueLifetimeVisits: 0,
  /** Taste profile (lib/taste-profile.ts): first two traits show at this many votes, all six (and the type name) at the second. */
  tasteFirstAt: 10,
  tasteFullAt: 30,
  /** A trait only counts as measured (shown on the wheel) after this many battles tested it (Alex, Nov 27 2026). */
  tasteAxisMin: 3,
  /**
   * Deck: while someone's taste profile isn't complete, seed battles that test a trait they still lack get this
   * multiplier (1 = off). Hot seed battles (real votes in the last 24h) get up to `hotBoost` (1 = off).
   */
  tasteGapBoost: 3,
  hotBoost: 2,
  /**
   * Deck: generic photo cards ("Coffee or Tea?": two photos, a bare "X or Y?" title, no story) get this multiplier
   * (Alex, Nov 27 2026: they're the last card bounced visitors see far more often than they're shown). 1 = off.
   */
  genericPhotoPenalty: 0.3,
  /** Votes between two about-you cards (2 = never two in a row, two battles between). */
  aboutMinGap: 2,
  /** A skipped question comes back once, this many votes later. */
  aboutSkipRetry: 10,
  /** Share of people (stable per account/browser) who never see about-you cards, to measure their cost in votes. */
  aboutHoldoutPct: 10,
  /**
   * "What's on your mind this week?" deck card (lib/mind.ts, Nov 26 2026): first asked after this many votes (0 = off),
   * again after mindDays. The topic picked multiplies matching battles' feed score by mindBoost (1 = off) for mindDays.
   */
  mindAt: 3,
  mindDays: 7,
  mindBoost: 5,
  /** Signed-out: "We're starting to really understand you" sign-up card after this many votes since the pick (0 = off). */
  mindNudgeAfter: 8,
  /** Share of people (stable per account/browser) who never see the card, to measure what it adds. */
  mindHoldoutPct: 10,
  /** Profile bar (Pickbot Phase 0): share of people (stable per account/browser) who never see it, to measure what it adds. */
  profileBarHoldoutPct: 10,
  /** Pickbot (docs/plans/pickbot-prd.html). 1 = every signed-in person (not the holdout); 0 = admins only (alpha). */
  pickbotOpen: 1,
  /** Answer model: 0 = Claude Sonnet 5.5 (launch choice), 1 = Claude Opus 5.5. */
  pickbotModelOpus: 0,
  /** Free Pickbot answers per person per New York day (Plus = unlimited). */
  pickbotFreePerDay: 3,
  /** Crowd battles a person can post from Pickbot per day (Plus = pickbotPlusCrowdPerDay). */
  pickbotCrowdPerDay: 1,
  pickbotPlusCrowdPerDay: 5,
  /** Similar battles (by theme) sent to Claude as crowd signals, and the votes one needs to count. */
  pickbotSimilarBattles: 10,
  pickbotMinCrowdVotes: 20,
  /** A crowd battle's results go back to the asker at this many votes, or when it closes. */
  pickbotResultsAt: 50,
  /** Default length of a Pickbot crowd battle, in hours. */
  pickbotCrowdHours: 24,
  /** "Ask Pickbot" card in the Vote deck, once per person at a tested position (lib/pickbot-promo.ts). 0 = off. */
  pickbotPromo: 1,
  /**
   * "People like you are asking" card in the Vote deck (lib/asking.ts): 1 = on. Shows after askingAt picks in a deck
   * visit (after the sex and age cards), then again every askingEvery picks with three new questions, at most
   * askingRounds times a visit.
   */
  askingCard: 1,
  askingAt: 6,
  askingEvery: 12,
  askingRounds: 3,
  /** Questions on the card (Alex, Nov 26: 5). */
  askingCount: 5,
  /** Share of people (stable per account) who don't get Pickbot, to measure what it adds. */
  pickbotHoldoutPct: 10,
  /**
   * "Post a question to keep voting" A/B test (services/post-gate.ts): share of people (accounts and guest browsers)
   * who must post a question after `postGateAfter` votes before voting on. 0 = off. People who ever posted are exempt.
   */
  postGateTestPct: 100,
  postGateAfter: 2,
  /**
   * Gate timing × email lock test (services/gate-email-rules.ts, Alex + Shimon Dec 1 2026): six equal groups, the
   * post wall after 2 / 3 / 4 votes × the email box after a guest posts optional / required. Starts by itself at
   * this New York minute (YYYYMMDDHHmm; 202612012359 = Dec 1 2026 11:59 PM); only people first seen from then on
   * join. 0 = off.
   */
  gateEmailTestFrom: 202612012359,
  /**
   * 1 = new people join only the three "email required" groups (Shimon, Dec 4 2026: optional groups closed to new
   * traffic; people already in them keep their group). 0 = all six groups again.
   */
  gateEmailRequiredOnly: 1,
  /**
   * Share of new people (0–100) in the "No question required" group (Shimon, Dec 5 2026): no post-a-question wall,
   * and the sign-up gate as on Nov 25 (`noGateSoftPct`). The rest go to the open wall groups (after 2/3/4). 0 = no new people in it.
   */
  gateEmailNoGatePct: 50,
  /**
   * Inside "No question required": % of signed-out people who get the closable sign-up dialog (B, keep voting)
   * instead of the sign-up wall after `guestVoteLimit` votes. Nov 25 ran 50/50; 0 since Dec 5 2026 (Shimon: the wall
   * won the sign-up gate test, so everyone in the group must sign up after the free votes).
   */
  noGateSoftPct: 0,
  /** Group B: the closable sign-up dialog shows again every this many votes after the free ones. */
  softGateEvery: 5,
  /** Close the loop (docs/rules/close-the-loop-and-experts.md): longest a battle can run, in hours (5 days). */
  maxBattleHours: 120,
  /** Posting is blocked while a user has this many closed battles with no reported choice (0 = off). */
  maxUnreportedBattles: 3,
  /** Correct picks needed for Pro (check), Expert (gold check) and Super expert (diamond check). */
  proAt: 20,
  expertAt: 50,
  superExpertAt: 100,
  /** Lifecycle emails (docs/emails.md). Vote milestones that send an email (0 = unused slot). */
  emailMilestone1: 1,
  emailMilestone2: 10,
  emailMilestone3: 50,
  emailMilestone4: 100,
  /** At most one milestone email per battle in this many hours (the highest crossed one wins). */
  emailMilestoneGapHours: 6,
  /** Engagement emails (roundup, nudges, voter updates…) per person. */
  emailPerDay: 1,
  emailPerWeek: 4,
  /** Optional ceiling on all emails except sign-in codes, per UTC day. 0 = no ceiling (Resend Pro, Nov 23 2026). */
  emailDailyBudget: 0,
  /** Local quiet hours: nothing sends from emailQuietStart:00 until emailQuietEnd:00. */
  emailQuietStart: 21,
  emailQuietEnd: 8,
  /** Skip "real-time" emails if the person used the app in the last N minutes (they already saw it). */
  emailActiveSkipMinutes: 30,
  /** "Needs more votes" goes out at the halfway point if a battle has fewer votes than this. */
  emailNeedsVotesUnder: 5,
  /** Weekly roundup: local day (0 = Sunday) and hour. */
  emailWeeklyDay: 0,
  emailWeeklyHour: 9,
  /** Data brain Phase 3: how much Shimon's engagement score moves the Vote deck order (0 = off). */
  engagementWeight: 2,
  /** Percent of people (by account/device) who keep the old deck order, to measure the engine's lift. */
  engagementHoldoutPct: 10,
  /** How much the deck's vote-vs-skip rate moves the order (Shimon, Nov 25 2026): battles people vote on rise, ones they skip sink. 0 = off. Same holdout as engagementWeight. */
  skipWeight: 1.5,
  /** Opener (Alex, Nov 27 2026): 1 = someone who hasn't voted or skipped yet gets the proven battle most people vote on as their first card (after a featured one, ahead of real people's battles for that one card). 0 = off. The engagement holdout keeps the old order. */
  openerOn: 1,
  /** A battle needs this many deck decisions (votes + skips by real people) to count as proven for the opener. */
  openerMinDecisions: 20,
  /** First cards (Shimon, Dec 2 2026; services/first-cards-rules.ts): 1 = someone who hasn't voted or skipped yet gets `firstCardsShow` battles picked at random from the `firstCardsPool` battles new visitors vote on most (deck and homepage hero); replaces the single opener. 0 = off (back to the opener). The engagement holdout keeps the old order. */
  firstCardsOn: 1,
  firstCardsPool: 5,
  firstCardsShow: 3,
  /** New-visitor views after which a battle's own first-timer vote rate counts as much as its fallback (general vote rate). */
  firstCardsMinSeen: 10,
  /** Start of the "First cards" test on Brain → Experiments (New York YYYYMMDDHHmm); browsers first seen from then count. */
  firstCardsFrom: 202612021200,
  /** Deck + homepage hero after the first cards (everyone): each slot is a real person's battle with this chance (0–1), else the battle most likely to get a vote. 1 = real people's battles always first (the old rule). */
  realShare: 0.67,
  /** Skip-streak rescue: after this many skips in a row, the deck brings the remaining card people vote on most to the front. 0 = off. */
  skipRescueAfter: 2,
  /** Data brain Phase 4: win-back emails to people drifting away. 0 = off (default), 1 = on. */
  winbackEmails: 0,
  /** "Results are in" for voters (Alex, Nov 27 2026): when a battle someone voted on closes without an outcome, the batched "How it turned out" email gives them the final split and whether they were with the crowd. 1 = on, 0 = off. */
  finalResultsEmails: 1,
  /** A battle needs this many real votes before its voters get the final result. */
  finalResultsMinVotes: 5,
  /** Percent of voters (stable per account) who never get final-result emails, to measure whether they bring people back. */
  finalResultsHoldoutPct: 20,
  /** Percent of lapsing people who get no email (stable per account), to measure whether the emails bring people back. */
  winbackHoldoutPct: 20,
  /** Lapsing = away ≥ twice your usual gap between active days, at least this many days… */
  winbackMinIdleDays: 3,
  /** …and at most this many (people gone longer are left alone). */
  winbackMaxIdleDays: 30,
  /** At most one win-back per person in this many days. */
  winbackCooldownDays: 14,
  /** Most win-back emails sent in one daily run. */
  winbackDailyMax: 200,
  /** Auto-seeding (Alex + Shimon, Nov 26 2026; services/auto-seed.ts): 1 = on, 0 = off. Needs ANTHROPIC_API_KEY (writing) and PIXABAY_API_KEY (photos; or an existing PEXELS_API_KEY). */
  autoSeed: 1,
  /** Watch the person ranked this high by real votes in the last 7 days (the 10th top voter)… */
  autoSeedRank: 10,
  /** …and when they have this many battles or fewer left in their deck… */
  autoSeedAt: 50,
  /** …write this many new seed battles… */
  autoSeedCount: 100,
  /** …this percent of them with photos (the rest text cards)… */
  autoSeedPhotoPct: 30,
  /** …then wait at least this many hours before the next batch. */
  autoSeedCooldownHours: 12,
  /** Brain "Clean" view counts real activity from this New York day on (YYYYMMDD). The "All data" view ignores it. */
  brainCleanFrom: 20261123,
  /** Admin "Sign-ups by source": engaged = voted on this many different days (or posted a battle)… */
  engagedMinVoteDays: 3,
  /** …within this many days of signing up. */
  engagedWindowDays: 14,
  /**
   * SEO (lib/seo.ts, Shimon Dec 1 2026): a closed public battle page is indexed by search engines (and listed in
   * /sitemap.xml) only with at least this many real (non-seed) votes. Thinner pages are noindex so they can't drag
   * the site down.
   */
  seoIndexMinVotes: 10,
} as const;
export type Economy = { -readonly [K in keyof typeof ECONOMY_DEFAULTS]: number };

export const FEATURE_DEFAULTS = {
  /** Hold every photo for admin review when no automated screener is configured. */
  requireImageModeration: false,
  /** Open flags that hide a battle pending review (0 = off): child safety, nudity/child safety, any reason. */
  childSafetyAutoHideReports: 2,
  severeAutoHideReports: 2,
  autoHideReports: 3,
};

export const POLICY_VERSION = "2026-11-draft";

/** Battle questions can tell a short story (Alex, Nov 22 2026). The deck shrinks long ones to fit. */
export const TITLE_MAX = 160;
