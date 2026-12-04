"use client";
import Link from "next/link";
import { ChevronDown, Pause } from "lucide-react";
import { handlePostRequired, openPostGate } from "@/components/battle/PostGate";
import { ExpertBadge } from "@/components/ui/ExpertBadge";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, setPP, toast } from "@/lib/client";
import { doneIds, markDone, unmarkDone } from "@/lib/seen";
import { SignupGate } from "@/components/auth/SignupGate";
import { AboutCard, type AboutCardPayload } from "./AboutCard";
import type { LikeYou } from "@/lib/like-you";
import { TasteReveal, type TasteMilestone } from "@/components/taste/TasteReveal";
import { ProfileBar } from "@/components/taste/ProfileBar";
import { PickbotPromoCard } from "./PickbotPromoCard";
import { MindCard } from "./MindCard";
import { MindNudgeCard, type MindNudge } from "./MindNudgeCard";
import { promoDue } from "@/lib/pickbot-promo";
import { AskingCard } from "./AskingCard";
import { askingDue, askingMemory } from "@/lib/asking";

const ASKING_KEY = "cp:asking";
import type { AskingCardData, AskingItem } from "@/server/services/asking";
import { withAnswer, withVote, type ProfileProgress } from "@/lib/profile-progress";
import { cn, pct, timeLeft, titleSizeClass } from "@/lib/utils";
import { AVATAR_TONES, TONE_CLASSES, kidAgeLabel } from "@/lib/constants";
import { pointsTier } from "@/server/services/priority";
import type { BattleCard } from "@/server/services/battles";
import { OptionFace } from "./OptionFace";
import { wink } from "@/components/layout/Logo";
import { RollCard } from "./RollCard";
import { isRollMilestone, ROLL_KEY } from "@/lib/streak";
import { PhotoFlag } from "./PhotoFlag";
import { ResultBars } from "./ResultBars";
import { rescueIndex } from "@/server/services/ranking";
import { cardKind, contentHash, currentSessionId, logEvent } from "@/lib/events";
import { MIX, TOPIC_COOKIE, pickerDue, streakTopic, topicGate, topicLabel, type DeckTopic, type TopicId } from "@/lib/topics";
import { TopicBadge, TopicChips, TopicEmpty, TopicPickerCard, TopicStreakCard } from "./TopicCards";

/** Topics A/B test, "topics" group (lib/topics.ts): what the deck needs. null = old deck. */
export type DeckTopics = {
  current: DeckTopic;
  counts: Record<TopicId, number>;
  pickerAt: number;
  streakRun: number;
  streakSkips: number;
  gateAt: number;
  softEvery: number;
};
type Card = BattleCard & { topic?: TopicId };
/** Still open for votes (a card can sit in the deck past its deadline). */
const stillOpen = (c: { deadline: string }) => !c.deadline || new Date(c.deadline).getTime() > Date.now();
const TOPIC_KEYS = { picker: "cp:topicPicker", skips: "cp:skips", streak: "cp:topicStreak", votes: "cp:topicVotes" };
function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

type Side = "A" | "B";
type PickMethod = "tap" | "swipe" | "key";
const other = (s: Side): Side => (s === "A" ? "B" : "A");
type VoteRes = { postGate?: boolean; results: { a: number; b: number; total: number }; points: number; ppBalance: number | null; guestVotesLeft?: number | null; softGate?: boolean; gatePrompt?: boolean; about?: AboutCardPayload | null; likeYou?: LikeYou | null; taste?: TasteMilestone | null; mind?: ({ kind: "ask" } | ({ kind: "nudge" } & MindNudge)) | null };

/**
 * Two ways to pick (Alex, Nov 21 2026): tap the photo you want, or swipe away the one you don't.
 * Either way the chosen photo grows to fill the card and shows result bars (Everyone, people like you,
 * plus Experts once expert votes exist). Results (Alex, Dec 2 2026, option 1 "Slower + hold" of 5 in
 * /mnt/project-files/previews/results-options/): they hold for RESULT_MS with a countdown bar, pressing
 * and holding the card pauses it ("Hold to keep seeing the results"), then the next battle comes up by itself.
 */
const AWAY_FRAC = 0.28; // drag past this share of the card width to swipe a photo away…
const FLING_PX_MS = 0.55; // …or flick faster than this
const THROW_MS = 340;
const RESULT_MS = 4000; // how long the picked photo and its scores show before the next battle (Alex, Dec 2: slower)
const FLY_MS = 280;

/** Short buzz where the browser supports it (Android Chrome; iOS Safari has no web vibration). */
function buzz(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

export function SwipeDeck({
  initial,
  signedIn,
  pp: initialPP,
  tiers,
  guestLeft: initialGuestLeft,
  guestLimit,
  softGate: initialSoft = false,
  likeYouMs = RESULT_MS,
  progress: initialProgress = null,
  pickbotPromo = null,
  asking = null,
  skipRescueAfter = 0,
  topics = null,
}: {
  initial: Card[];
  signedIn: boolean;
  pp: number | null;
  tiers: { highAt: number; topAt: number };
  /** Free votes left for a signed-out visitor (null when signed in). */
  guestLeft: number | null;
  guestLimit: number;
  /** Sign-up gate test, group B: past the free votes they keep voting and get a closable dialog instead of a wall. */
  softGate?: boolean;
  /** How long a result shows when it has a "people like you" row (economy likeYouResultMs). */
  likeYouMs?: number;
  /** Profile bar (Pickbot Phase 0); null = holdout or unknown viewer, no bar. */
  progress?: ProfileProgress | null;
  /** One-time "Ask Pickbot" card: after `at` picks this visit (lib/pickbot-promo.ts); null = not for this person. */
  pickbotPromo?: { at: number } | null;
  /** "People like you are asking" card (lib/asking.ts); null = off or nothing to show. */
  asking?: AskingCardData | null;
  /** Skip-streak rescue: after this many skips in a row the best remaining card comes next (economy skipRescueAfter; 0 = off). */
  skipRescueAfter?: number;
  /** Topics A/B test (lib/topics.ts): the chip row and topic cards; null = old deck (control group). */
  topics?: DeckTopics | null;
}) {
  const [queue, setQueue] = useState<Card[]>(initial);
  // Topics (topics group only): the deck's topic, battles left per topic, and the topic cards.
  const [topic, setTopic] = useState<DeckTopic>(topics?.current ?? MIX);
  const topicRef = useRef<DeckTopic>(topics?.current ?? MIX);
  const [counts, setCounts] = useState<Partial<Record<TopicId, number>>>(topics?.counts ?? {});
  const [switching, setSwitching] = useState(false);
  const [picker, setPicker] = useState(false);
  const pickerShown = useRef(true);
  const [streak, setStreak] = useState<{ topic: TopicId; run: number } | null>(null);
  const recentTopics = useRef<TopicId[]>([]);
  const [topicVotes, setTopicVotes] = useState<Record<string, number>>({});
  const [topicPrompt, setTopicPrompt] = useState(false);
  useEffect(() => {
    if (!topics) return;
    try {
      pickerShown.current = localStorage.getItem(TOPIC_KEYS.picker) === "1";
    } catch {}
    setTopicVotes(readJson(TOPIC_KEYS.votes, {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Opened straight into a topic from a link (homepage tile, ad): log it as a topic choice.
  useEffect(() => {
    if (!topics || topics.current === MIX) return;
    if (new URLSearchParams(window.location.search).get("topic") === topics.current)
      logEvent("topic_selected", { topic: topics.current, from: "link", prev: MIX, picks: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The deck's topic lives in a cookie so the Vote page opens on it next time (and after sign-up).
  useEffect(() => {
    if (!topics) return;
    document.cookie = `${TOPIC_COOKIE}=${topic}; path=/; max-age=31536000; samesite=lax`;
  }, [topic, topics]);
  const [guestLeft, setGuestLeft] = useState(initialGuestLeft);
  const [soft, setSoft] = useState(initialSoft);
  const [prompt, setPrompt] = useState(false);
  // About-you card (lib/about.ts): the server says after a vote; it shows as the next card once the result is done.
  const [about, setAbout] = useState<AboutCardPayload | null>(null);
  const pendingAbout = useRef<AboutCardPayload | null>(null);
  const [taste, setTaste] = useState<TasteMilestone | null>(null);
  const pendingTaste = useRef<TasteMilestone | null>(null);
  // "What's on your mind this week?" card, or its sign-up nudge (lib/mind.ts): the server says after a vote.
  type MindSlot = { kind: "ask" } | ({ kind: "nudge" } & MindNudge);
  const [mind, setMind] = useState<MindSlot | null>(null);
  const pendingMind = useRef<MindSlot | null>(null);
  const [likeYou, setLikeYou] = useState<LikeYou | null>(null);
  const likeYouShown = useRef(false);
  // The result's countdown to the next battle; pressing and holding the card pauses it.
  const nextTimer = useRef<{ id: ReturnType<typeof setTimeout> | null; fire: () => void; left: number; at: number } | null>(null);
  const [countdown, setCountdown] = useState<{ total: number; paused: boolean } | null>(null);
  useEffect(() => () => {
    if (nextTimer.current?.id) clearTimeout(nextTimer.current.id);
  }, []);
  function startNext(fire: () => void, ms: number) {
    const t = {
      id: null as ReturnType<typeof setTimeout> | null,
      left: ms,
      at: Date.now(),
      fire: () => {
        nextTimer.current = null;
        setCountdown(null);
        fire();
      },
    };
    t.id = setTimeout(t.fire, ms);
    nextTimer.current = t;
    setCountdown({ total: ms, paused: false });
  }
  function holdNext() {
    const t = nextTimer.current;
    if (!t?.id) return;
    clearTimeout(t.id);
    t.id = null;
    t.left = Math.max(0, t.left - (Date.now() - t.at));
    setCountdown((c) => c && { ...c, paused: true });
  }
  function releaseNext() {
    const t = nextTimer.current;
    if (!t || t.id) return;
    t.at = Date.now();
    t.id = setTimeout(t.fire, t.left);
    setCountdown((c) => c && { ...c, paused: false });
  }
  const [voted, setVoted] = useState<Side | null>(null);
  const [result, setResult] = useState<{ a: number; b: number; total: number } | null>(null);
  const [fly, setFly] = useState<-1 | 1 | 0>(0);
  // The grabbed photo and its offset, and the photo swiped off the card (the one NOT picked).
  const [grab, setGrab] = useState<{ side: Side; dx: number; dy: number } | null>(null);
  const [thrown, setThrown] = useState<{ side: Side; dir: -1 | 1 } | null>(null);
  const [pp, setPp] = useState(initialPP);
  // Profile bar: moves by one on each new deck vote and drops a core question once its card is answered. On
  // completion it shows the done state for a few seconds, then goes away.
  const [progress, setProgress] = useState(initialProgress);
  const [celebrate, setCelebrate] = useState(false);
  const bump = useCallback((change: (p: ProfileProgress) => ProfileProgress) => setProgress((p) => p && change(p)), []);
  const wasComplete = useRef(initialProgress?.complete ?? true);
  useEffect(() => {
    if (!progress?.complete || wasComplete.current) return;
    wasComplete.current = true;
    setCelebrate(true);
    const t = setTimeout(() => setCelebrate(false), 4000);
    return () => clearTimeout(t);
  }, [progress?.complete]);
  const showBar = !!progress && (!progress.complete || celebrate);
  const [session, setSession] = useState({ votes: 0, points: 0 });
  const [promo, setPromo] = useState<{ at: number; picks: number } | null>(null);
  const promoShown = useRef(false);
  const [askingNow, setAskingNow] = useState<{ items: AskingItem[]; round: number; picks: number; mode: AskingCardData["mode"] } | null>(null);
  // How many times the card showed this tab session, and at which pick (kept across deck visits, so it never comes
  // straight back after a trip to Pickbot).
  const askingShown = useRef(0);
  const askingLastAt = useRef<number | null>(null);
  // The questions are fetched one pick before they're due, so they use the sex / age cards answered so far.
  const askingNext = useRef<Promise<AskingCardData | null> | null>(null);
  // "You're on a roll" card: picks this tab session (survives switching tabs), and the milestone on screen.
  const rollCount = useRef(0);
  const [roll, setRoll] = useState<number | null>(null);
  useEffect(() => {
    try {
      rollCount.current = Number(sessionStorage.getItem(ROLL_KEY)) || 0;
      const m = askingMemory(sessionStorage.getItem(ASKING_KEY), rollCount.current);
      askingShown.current = m.shown;
      askingLastAt.current = m.lastAt;
    } catch {}
  }, []);
  const shownAt = useRef(Date.now());
  const drag = useRef<{ side: Side; x: number; y: number; dx: number; moved: boolean; w: number; lx: number; lt: number; v: number; armed: boolean; end: () => void } | null>(null);
  const justDragged = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  // A long story can push the A/B tiles below the card's fold (small phones); then a "Scroll to pick" pill shows until they're in view.
  const optsRef = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState<number | null>(null); // null = tiles in view; else px the pill sits above the card's bottom
  const checkBelow = useCallback(() => {
    const el = cardRef.current;
    const opts = optsRef.current;
    if (!el || !opts) return setBelow(null);
    const card = el.getBoundingClientRect();
    const tab = document.querySelector("[data-tabbar]")?.getBoundingClientRect();
    const screenBottom = tab && tab.top > innerHeight / 2 ? tab.top : innerHeight;
    const seen = Math.min(card.bottom, screenBottom);
    setBelow(opts.getBoundingClientRect().top + 100 > seen ? Math.max(0, card.bottom - seen) : null);
  }, []);
  const seen = useRef(new Set(initial.map((i) => i.id)));
  // Skips in a row (reset by any vote), for the skip-streak rescue; `rescued` marks the card it brought forward.
  const skipStreak = useRef(0);
  const rescued = useRef<string | null>(null);
  const card = queue[0];
  const peek = queue[1];
  useEffect(() => {
    checkBelow();
    window.addEventListener("resize", checkBelow);
    window.addEventListener("scroll", checkBelow, { passive: true });
    return () => {
      window.removeEventListener("resize", checkBelow);
      window.removeEventListener("scroll", checkBelow);
    };
  }, [card?.id, checkBelow]);

  // Data brain: every card that reaches the top of the deck, in order (docs/brain/data-dictionary.md).
  const deckPos = useRef(0);
  const lastKinds = useRef<string[]>([]);
  useEffect(() => {
    shownAt.current = Date.now();
    if (!card) return;
    const kind = cardKind(card.imageA, card.imageB);
    logEvent("card_shown", {
      battleId: card.id,
      pos: ++deckPos.current,
      kind,
      prevKinds: lastKinds.current.join(","),
      votesShown: card.votesA + card.votesB,
      ageHours: Math.round((Date.now() - Date.parse(card.createdAt)) / 36e5),
      hasContext: !!card.context,
      titleLen: card.title.length,
      authorTier: card.authorTier,
      cv: contentHash([card.title, card.context, card.labelA, card.labelB, card.descA, card.descB, card.imageA, card.imageB]),
      signedIn,
      surface: "deck",
      arm: card.arm ?? null,
      opener: !!card.opener,
      first: !!card.firstPick,
      rescue: rescued.current === card.id,
      topic: card.topic ?? null,
      ...(topics ? { deckTopic: topicRef.current } : {}),
    });
    lastKinds.current = [...lastKinds.current, kind].slice(-3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  // Data brain: the deck ran out ("You're all caught up"), once per deck visit, so we can see when supply runs thin.
  const emptyLogged = useRef(false);
  useEffect(() => {
    if (card || emptyLogged.current) return;
    emptyLogged.current = true;
    logEvent("deck_empty", { pos: deckPos.current, signedIn });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  // Drop any window listeners from an unfinished drag if the deck unmounts.
  useEffect(() => () => drag.current?.end(), []);

  // Never show a battle this browser already voted on or skipped (e.g. a cached feed after switching tabs).
  useEffect(() => {
    const done = doneIds();
    setQueue((q) => q.filter((i) => !done.has(i.id) && stillOpen(i)));
  }, []);

  // Keep the tier line in sync with balance changes from anywhere (e.g. the reason bonus).
  useEffect(() => {
    const on = (e: Event) => setPp((e as CustomEvent<number>).detail);
    window.addEventListener("pt:pp", on);
    return () => window.removeEventListener("pt:pp", on);
  }, []);

  const loadMore = useCallback(async () => {
    try {
      const r = await api<{ items: Card[]; counts?: Record<TopicId, number> }>(`/api/feed${topics ? `?topic=${topicRef.current}` : ""}`);
      if (topics && r.counts) setCounts(r.counts);
      const done = doneIds();
      const fresh = r.items.filter((i) => !seen.current.has(i.id) && !done.has(i.id) && stillOpen(i));
      fresh.forEach((i) => seen.current.add(i.id));
      if (fresh.length) setQueue((q) => [...q, ...fresh]);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Switch the deck to another topic (or back to Mix): a fresh deck from the server for it. */
  const switchTopic = useCallback(
    async (t: DeckTopic, from: string) => {
      if (!topics) return;
      logEvent("topic_selected", { topic: t, from, prev: topicRef.current, picks: rollCount.current });
      topicRef.current = t;
      setTopic(t);
      setStreak(null);
      setPicker(false);
      recentTopics.current = [];
      emptyLogged.current = false;
      setSwitching(true);
      try {
        const r = await api<{ items: Card[]; counts?: Record<TopicId, number> }>(`/api/feed?topic=${t}`);
        if (topicRef.current !== t) return;
        if (r.counts) setCounts(r.counts);
        const done = doneIds();
        const fresh = r.items.filter((i) => !done.has(i.id) && stillOpen(i));
        fresh.forEach((i) => seen.current.add(i.id));
        setQueue(fresh);
      } catch {
        toast("Couldn’t load that topic. Try again.", "error");
      } finally {
        if (topicRef.current === t) setSwitching(false);
      }
    },
    [topics],
  );

  useEffect(() => {
    if (switching) return;
    if (queue.length < 3) loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.length, loadMore]);

  const advance = useCallback((dir: -1 | 1) => {
    setFly(dir);
    setTimeout(() => {
      // Skip past any battle whose deadline passed while it waited in the queue.
      setQueue((q) => q.slice(1).filter(stillOpen));
      setFly(0);
      setGrab(null);
      setThrown(null);
      setVoted(null);
      setResult(null);
      setLikeYou(null);
    }, FLY_MS);
  }, []);

  const gated = !signedIn && !soft && guestLeft !== null && guestLeft <= 0;

  async function vote(side: Side, method: PickMethod): Promise<boolean> {
    if (!card || fly || gated) return false;
    if (voted === side) return true;
    const prev = voted;
    setVoted(side);
    const dwellMs = Date.now() - shownAt.current;
    setResult(pct(card.votesA + (side === "A" ? 1 : 0), card.votesB + (side === "B" ? 1 : 0)));
    // Remember it right away, so leaving the tab before the request finishes can't bring it back.
    markDone(card.id);
    skipStreak.current = 0;
    // Wink the logo the instant the pick lands, not after the server answers.
    if (!prev) wink();
    try {
      const r = await api<VoteRes>(`/api/battles/${card.slug}/vote`, {
        body: { side, source: "feed", ...(prev ? {} : { dwellMs }), meta: { method, pos: deckPos.current, sessionId: currentSessionId() ?? undefined, ...(topics ? { topic: topicRef.current } : {}) } },
      });
      if (r.guestVotesLeft != null) setGuestLeft(r.guestVotesLeft);
      if (r.softGate != null) setSoft(r.softGate);
      if (r.gatePrompt) setPrompt(true);
      if (r.about) pendingAbout.current = r.about;
      if (r.taste) pendingTaste.current = r.taste;
      if (r.mind) pendingMind.current = r.mind;
      setLikeYou(r.likeYou ?? null);
      likeYouShown.current = !!r.likeYou;
      setResult(r.results);
      setPP(r.ppBalance);
      if (r.ppBalance != null) setPp(r.ppBalance);
      setSession((s) => ({ votes: s.votes + (prev ? 0 : 1), points: s.points + r.points }));
      if (!prev) bump(withVote);
      // Post-to-keep-voting test: the wall comes up once this result has shown.
      if (r.postGate) openPostGate(RESULT_MS);
      if (r.points > 0) toast(`+${r.points} for voting`, "pp");
      return true;
    } catch (e) {
      if (prev) {
        setVoted(prev);
        toast((e as Error).message, "error");
        return false;
      }
      unmarkDone(card.id);
      if (handlePostRequired(e)) {
        setVoted(null);
        setResult(null);
        return false;
      }
      // Your own battle slipped into the deck (stale cache): move on quietly, no red error.
      if (e instanceof ApiError && e.code === "OWN_BATTLE") {
        setVoted(null);
        setResult(null);
        markDone(card.id);
        advance(-1);
        return false;
      }
      if (e instanceof ApiError && e.code === "SIGNUP_REQUIRED") {
        setVoted(null);
        setResult(null);
        setGuestLeft(0);
        return false;
      }
      // It closed while it sat in the deck: no red error, just the next battle (Dec 2 2026).
      if (e instanceof ApiError && e.code === "VOTING_CLOSED") {
        setVoted(null);
        setResult(null);
        markDone(card.id);
        toast("That one just closed. Here’s the next battle.");
        advance(-1);
        return false;
      }
      setVoted(null);
      setResult(null);
      toast((e as Error).message, "error");
      return false;
    }
  }

  /**
   * Drag a photo. Listeners live on window (not the photo) so the gesture always ends, even when
   * the mouse leaves the window, the tab loses focus or the browser cancels the pointer: whatever
   * ends it, past the line (or off the screen edge) is a pick, short of it springs back.
   */
  function startDrag(side: Side, e: React.PointerEvent) {
    drag.current?.end();
    const w = cardRef.current?.offsetWidth ?? 360;
    const d = { side, x: e.clientX, y: e.clientY, dx: 0, moved: false, w, lx: e.clientX, lt: e.timeStamp, v: 0, armed: false, end: () => {} };
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - d.x;
      const dy = ev.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > 6) d.moved = true;
      if (!d.moved) return;
      ev.preventDefault();
      const dt = ev.timeStamp - d.lt;
      if (dt > 0) d.v = 0.7 * ((ev.clientX - d.lx) / dt) + 0.3 * d.v;
      d.lx = ev.clientX;
      d.lt = ev.timeStamp;
      d.dx = dx;
      const isArmed = Math.abs(dx) > d.w * AWAY_FRAC;
      if (isArmed && !d.armed) buzz(8);
      d.armed = isArmed;
      setGrab({ side, dx, dy: dy * 0.6 });
      // Dragged right up to the screen edge: that's a pick, don't wait for the release.
      if (isArmed && (ev.clientX <= 2 || ev.clientX >= window.innerWidth - 2)) finish();
    };
    const finish = () => {
      cleanup();
      if (drag.current === d) drag.current = null;
      if (!d.moved) return;
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 400);
      const flung = Math.abs(d.v) > FLING_PX_MS && Math.abs(d.dx) > 24 && Math.sign(d.v) === Math.sign(d.dx);
      if (Math.abs(d.dx) > d.w * AWAY_FRAC || flung) swipeAway(side, d.dx < 0 ? -1 : 1);
      else setGrab(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (d.moved) {
        d.dx = ev.clientX - d.x || d.dx;
      }
      finish();
    };
    const onLeave = (ev: MouseEvent) => {
      if (!ev.relatedTarget) finish(); // mouse left the window
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", finish);
      document.removeEventListener("mouseout", onLeave);
    };
    d.end = cleanup;
    drag.current = d;
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", finish);
    document.addEventListener("mouseout", onLeave);
  }

  // Every pick (tap, swipe-away, ← / →): the pick fills the card, its scores show for
  // RESULT_MS, then the next battle.
  async function pick(side: Side, method: PickMethod, dir: -1 | 1 = side === "A" ? -1 : 1) {
    if (!card || voted || fly || roll || about || taste || promo || mind || askingNow || picker || streak || switching) return;
    const started = Date.now();
    likeYouShown.current = false;
    const ok = await vote(side, method);
    if (!ok) {
      setThrown(null);
      return;
    }
    const n = ++rollCount.current;
    try {
      sessionStorage.setItem(ROLL_KEY, String(n));
    } catch {}
    // Topics group: count votes per topic (for the topic sign-up nudge) and the run of same-topic votes on Mix.
    let topicCard: "picker" | { topic: TopicId; run: number } | null = null;
    if (topics) {
      const on = topicRef.current;
      if (on !== MIX && !signedIn) {
        const tv = { ...readJson<Record<string, number>>(TOPIC_KEYS.votes, {}) };
        tv[on] = (tv[on] ?? 0) + 1;
        writeJson(TOPIC_KEYS.votes, tv);
        setTopicVotes(tv);
        if (topicGate({ votes: tv[on], at: topics.gateAt, soft, every: topics.softEvery }) === "prompt") setTopicPrompt(true);
      }
      if (on === MIX && card.topic) recentTopics.current = [...recentTopics.current, card.topic].slice(-10);
      if (pickerDue({ picks: n, at: topics.pickerAt, topic: on, shown: pickerShown.current, busy: false })) topicCard = "picker";
      else {
        const offered = readJson<string[]>(TOPIC_KEYS.streak, []);
        const t = streakTopic({ recent: recentTopics.current, run: topics.streakRun, skips: readJson<number>(TOPIC_KEYS.skips, 0), minSkips: topics.streakSkips, topic: on, offered });
        if (t) topicCard = { topic: t, run: topics.streakRun };
      }
    }
    setTimeout(() => buzz(10), 120);
    startNext(() => {
      advance(dir);
      const special = !!pendingAbout.current || !!pendingTaste.current || !!pendingMind.current;
      if (pendingMind.current) {
        const m = pendingMind.current;
        pendingMind.current = null;
        setTimeout(() => setMind(m), FLY_MS);
      }
      if (pendingAbout.current) {
        const a = pendingAbout.current;
        pendingAbout.current = null;
        setTimeout(() => setAbout(a), FLY_MS);
      }
      if (pendingTaste.current) {
        const t = pendingTaste.current;
        pendingTaste.current = null;
        setTimeout(() => setTaste(t), FLY_MS);
      }
      if (isRollMilestone(n)) {
        setRoll(n);
        buzz(30);
      }
      // Topic cards (topics group) wait for a pick with no about-you, taste, mind or roll card coming up.
      let topicNow = false;
      if (topicCard && !special && !isRollMilestone(n)) {
        topicNow = true;
        if (topicCard === "picker") {
          pickerShown.current = true;
          try {
            localStorage.setItem(TOPIC_KEYS.picker, "1");
          } catch {}
          setTimeout(() => setPicker(true), FLY_MS);
        } else {
          const tc = topicCard;
          writeJson(TOPIC_KEYS.streak, [...readJson<string[]>(TOPIC_KEYS.streak, []), tc.topic]);
          recentTopics.current = [];
          setTimeout(() => setStreak(tc), FLY_MS);
        }
      }
      // The Ask Pickbot card waits for a pick with no other special card (about-you, taste, roll, topic) coming up.
      const busy = special || isRollMilestone(n) || topicNow;
      const promoNow = !!pickbotPromo && promoDue({ picks: n, at: pickbotPromo.at, shown: promoShown.current, busy });
      if (pickbotPromo && promoNow) {
        promoShown.current = true;
        setTimeout(() => setPromo({ at: pickbotPromo.at, picks: n }), FLY_MS);
      }
      // "People like you are asking" waits the same way, and never lands on the same pick as the Pickbot card.
      if (asking) {
        const due = { at: asking.at, every: asking.every, rounds: asking.rounds.length, shown: askingShown.current, lastAt: askingLastAt.current };
        if (askingDue({ ...due, picks: n, busy: busy || promoNow })) {
          const round = askingShown.current++;
          askingLastAt.current = n;
          try {
            sessionStorage.setItem(ASKING_KEY, JSON.stringify({ shown: askingShown.current, lastAt: n }));
          } catch {}
          const fresh = askingNext.current ?? Promise.resolve(null);
          askingNext.current = null;
          const started = Date.now();
          fresh.then((c) => {
            const items = c?.rounds[round] ?? c?.rounds.at(-1) ?? asking.rounds[round];
            if (!items?.length) return;
            setTimeout(() => setAskingNow({ items, round: round + 1, picks: n, mode: c?.mode ?? asking.mode }), Math.max(0, FLY_MS - (Date.now() - started)));
          });
        } else if (!askingNext.current && askingDue({ ...due, picks: n + 1, busy: false })) {
          askingNext.current = api<{ card: AskingCardData | null }>("/api/asking").then((r) => r.card, () => null);
        }
      }
    }, Math.max(0, (likeYouShown.current ? Math.max(likeYouMs, RESULT_MS) : RESULT_MS) - (Date.now() - started)));
  }

  // Swipe away: that photo flies off and the other one is the pick.
  function swipeAway(side: Side, dir: -1 | 1) {
    if (!card || thrown || voted || fly) return;
    buzz(18);
    setThrown({ side, dir });
    setGrab(null);
    pick(other(side), "swipe", dir);
  }

  function skip() {
    if (!card || voted || fly || thrown || roll || about || promo || mind || askingNow || picker || streak || switching) return;
    markDone(card.id);
    if (topics) writeJson(TOPIC_KEYS.skips, readJson<number>(TOPIC_KEYS.skips, 0) + 1);
    api(`/api/battles/${card.slug}/skip`, { method: "POST" }).catch(() => {});
    skipStreak.current += 1;
    // After a skip streak, bring the remaining card people vote on most to the front (it shows after this one leaves).
    const rest = queue.slice(1);
    const i = rescueIndex(rest, skipStreak.current, skipRescueAfter);
    if (i > 0) {
      const target = rest[i];
      rescued.current = target.id;
      skipStreak.current = 0;
      setQueue((q) => [q[0], target, ...q.slice(1).filter((c) => c.id !== target.id)]);
    }
    advance(-1);
  }

  /** A flagged battle leaves the deck right away. */
  function afterFlag() {
    if (card && !voted) skip();
  }

  // Keyboard: ← A, → B, ↓ skip
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.querySelector("[data-flag-sheet]")) return;
      if (e.key === "ArrowLeft") pick("A", "key");
      else if (e.key === "ArrowRight") pick("B", "key");
      else if (e.key === "ArrowDown") skip();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const tier = pp != null ? pointsTier(pp, tiers.highAt, tiers.topAt) : null;
  const tierLine = tier ? (tier.next ? `${tier.toNext} ⚡ to ${tier.next} priority.` : "Top priority — your battles go first.") : null;

  const header = (
    <div className="sticky top-16 z-30 -mx-4 bg-page px-4 pb-3">
      <p className="text-xs text-zinc-500" data-tour="status">
        {tierLine ?? (
          <>
            {guestLeft != null && guestLeft > 0
              ? `${guestLeft} free vote${guestLeft === 1 ? "" : "s"} left.`
              : guestLeft === 0
                ? soft
                  ? "Keep voting, or sign up to save your picks."
                  : "You’ve used your free votes."
                : "Votes count without an account."}{" "}
            <Link href="/signin?callbackUrl=/vote" className="text-accent">
              Sign up to earn ⚡
            </Link>
          </>
        )}
      </p>
      {showBar && progress && (
        <ProfileBar p={progress} place="deck" celebrate={celebrate} className="mt-2" onAsk={about || taste ? undefined : (q) => setAbout({ id: q })} />
      )}
      {topics && <TopicChips current={topic} counts={counts} onPick={(t) => !voted && !fly && switchTopic(t, "chips")} />}
    </div>
  );

  // Topics group, guest in a topic: after `gateAt` votes in it, "You've judged 10 Couples battles. Sign in to keep going."
  const topicHeadline =
    topics && topic !== MIX
      ? {
          badge: topicLabel(topic),
          title: `You’ve judged ${topicVotes[topic] ?? 0} ${topicLabel(topic)} battles.`,
          sub: "Sign in to keep going, and see how people like you voted on them.",
        }
      : undefined;
  const topicWall = !!topics && !signedIn && !soft && topic !== MIX && topics.gateAt > 0 && (topicVotes[topic] ?? 0) >= topics.gateAt;
  const topicGateOn = topicWall || topicPrompt;
  useEffect(() => {
    if (topicGateOn) logEvent("topic_gate_shown", { topic, votes: topicVotes[topic] ?? 0, wall: topicWall });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicGateOn]);

  if (switching)
    return (
      <div>
        {header}
        <div className="mt-2 h-[440px] animate-pulse rounded-[20px] bg-white/60" aria-label="Loading" />
      </div>
    );

  if (!card && topics && topic !== MIX)
    return (
      <div>
        {header}
        <TopicEmpty key={topic} topic={topic} signedIn={signedIn} onMix={() => switchTopic(MIX, "empty")} />
      </div>
    );

  if (!card)
    return (
      <div>
        {header}
        <div className="card mt-2 flex flex-col items-center gap-2 px-6 py-12 text-center">
          <h1 className="text-xl">You’re all caught up</h1>
          {signedIn && <p className="text-zinc-600">+{session.points} ⚡ this session.</p>}
          {tierLine && <p className="text-sm text-zinc-500">{tierLine}</p>}
          <Link href="/post" className="btn-cta mt-3">
            Post a battle
          </Link>
        </div>
      </div>
    );

  if ((gated || topicWall) && !voted)
    return (
      <div>
        {header}
        <SignupGate
          key={topicWall ? `t-${topic}` : "free"}
          limit={guestLimit}
          next="/vote"
          place={topicWall ? "deck_topic" : "deck"}
          headline={topicWall ? topicHeadline : undefined}
          log={{ pos: deckPos.current, battleId: card.id, ...(topics ? { topic } : {}) }}
        />
      </div>
    );

  const handle = card.authorHandle ? `@${card.authorHandle}` : (card.authorName ?? "someone");
  const parentOf = card.authorKidAges[0] ? `parent of a ${kidAgeLabel(card.authorKidAges[0])} y/o` : null;
  const avatarTone = AVATAR_TONES[session.votes % AVATAR_TONES.length];
  const style: React.CSSProperties = fly
    ? { transform: `translateX(${fly * 460}px) rotate(${fly * 16}deg)`, opacity: 0, transition: `transform ${FLY_MS}ms ease, opacity ${FLY_MS}ms ease` }
    : { transition: "transform 200ms ease" };

  const armed = !!grab && Math.abs(grab.dx) > (cardRef.current?.offsetWidth ?? 360) * AWAY_FRAC;
  // The photo that fills the card: the tapped pick, or the one left after a swipe-away.
  const winner: Side | null = thrown ? other(thrown.side) : voted;
  const EASE = "cubic-bezier(.2,1,.3,1)";
  const MOVE = `left 380ms ${EASE}, width 380ms ${EASE}, transform 320ms cubic-bezier(.2,1.4,.4,1), opacity 240ms ease, box-shadow 240ms ease`;

  function photoStyle(s: Side): React.CSSProperties {
    const half: React.CSSProperties = { left: s === "A" ? 0 : "calc(50% + 4px)", width: "calc(50% - 4px)" };
    if (thrown?.side === s) {
      const w = cardRef.current?.offsetWidth ?? 360;
      return {
        ...half,
        transform: `translate(${thrown.dir * (w + 160)}px, ${grab?.dy ?? -20}px) rotate(${thrown.dir * 28}deg) scale(1.05)`,
        transition: `transform ${THROW_MS}ms cubic-bezier(.4,.1,.8,.6)`,
        zIndex: 30,
        boxShadow: "0 30px 60px rgba(0,0,0,.28)",
      };
    }
    if (winner === s)
      return {
        left: 0,
        width: "100%",
        zIndex: 10,
        boxShadow: s === "A" ? "var(--shadow-glow-a)" : "var(--shadow-glow-b)",
        transition: MOVE,
      };
    // The one not picked (after a tap) steps back out of the way.
    if (winner) return { ...half, transform: "scale(0.9)", opacity: 0, pointerEvents: "none", transition: MOVE };
    if (grab?.side === s)
      return {
        ...half,
        transform: `translate(${grab.dx}px, ${grab.dy}px) rotate(${grab.dx / 14}deg) scale(1.04)`,
        zIndex: 30,
        boxShadow: "0 26px 50px rgba(0,0,0,.26)",
        cursor: "grabbing",
      };
    // While the other photo is dragged away, this one leans in as the pick-to-be.
    if (grab) return { ...half, transform: armed ? "scale(1.03)" : "scale(1)", zIndex: 5, transition: MOVE };
    // Not touched: spring back with a little overshoot.
    return { ...half, transition: MOVE };
  }


  return (
    <div>
      {header}
      {prompt && (
        <SignupGate soft limit={guestLimit} next="/vote" place="deck" log={{ pos: deckPos.current }} onClose={() => setPrompt(false)} />
      )}
      {topicPrompt && !prompt && (
        <SignupGate
          soft
          limit={guestLimit}
          next="/vote"
          place="deck_topic"
          headline={topicHeadline}
          log={{ pos: deckPos.current, topic }}
          onClose={() => setTopicPrompt(false)}
        />
      )}
      <div
        className={cn(
          "relative min-h-[440px]",
          topics
            ? showBar
              ? "h-[calc(100dvh-20.85rem)] md:h-[calc(100dvh-15.5rem)]"
              : "h-[calc(100dvh-18.1rem)] md:h-[calc(100dvh-12.75rem)]"
            : showBar
              ? "h-[calc(100dvh-18.1rem)] md:h-[calc(100dvh-12.75rem)]"
              : "h-[calc(100dvh-15.35rem)] md:h-[calc(100dvh-10rem)]",
        )}
      >
        {picker && topics && (
          <TopicPickerCard
            picks={rollCount.current}
            counts={counts}
            onPick={(t) => {
              setPicker(false);
              if (t === MIX) logEvent("topic_selected", { topic: MIX, from: "picker", prev: MIX, picks: rollCount.current });
              else switchTopic(t, "picker");
            }}
            onSkip={() => {
              logEvent("topic_picker_skipped", { picks: rollCount.current });
              setPicker(false);
            }}
          />
        )}
        {streak && !picker && (
          <TopicStreakCard
            topic={streak.topic}
            run={streak.run}
            onYes={() => {
              logEvent("topic_streak_tap", { topic: streak.topic });
              switchTopic(streak.topic, "streak");
            }}
            onNo={() => {
              logEvent("topic_streak_dismissed", { topic: streak.topic });
              setStreak(null);
            }}
          />
        )}
        {roll != null && <RollCard count={roll} onDone={() => setRoll(null)} />}
        {about && (
          <AboutCard
            key={about.id}
            card={about}
            signedIn={signedIn}
            onDone={(answer) => {
              if (answer) bump((p) => withAnswer(p, about.id));
              setAbout(null);
            }}
          />
        )}
        {taste && <TasteReveal t={taste} onDone={() => setTaste(null)} />}
        {mind?.kind === "ask" && (
          <MindCard
            onDone={(topic, items) => {
              setMind(null);
              // The next battles, steered toward the topic, go to the front of the deck.
              const done = doneIds();
              const fresh = items.filter((i) => !done.has(i.id));
              if (topic && fresh.length) {
                fresh.forEach((i) => seen.current.add(i.id));
                const ids = new Set(fresh.map((i) => i.id));
                setQueue((q) => [...fresh, ...q.filter((i) => !ids.has(i.id))]);
              }
            }}
          />
        )}
        {mind?.kind === "nudge" && <MindNudgeCard n={mind} onDone={() => setMind(null)} />}
        {promo && !about && !taste && <PickbotPromoCard at={promo.at} picks={promo.picks} onDone={() => setPromo(null)} />}
        {askingNow && asking && !about && !taste && !promo && !mind && (
          <AskingCard
            key={askingNow.round}
            items={askingNow.items}
            mode={askingNow.mode}
            round={askingNow.round}
            picks={askingNow.picks}
            signedIn={signedIn}
            onVoted={(r) => {
              if (r.guestVotesLeft != null) setGuestLeft(r.guestVotesLeft);
              setSession((s) => ({ ...s, votes: s.votes + 1 }));
              bump(withVote);
            }}
            onDone={() => setAskingNow(null)}
          />
        )}
        {peek && <div aria-hidden className="deck-peek absolute inset-0 translate-y-3 scale-95 rounded-[20px] bg-white opacity-70 shadow-soft" />}
        <article
          ref={cardRef}
          key={card.id}
          aria-label={card.title}
          className="deck-card animate-pop absolute inset-0 flex select-none flex-col overflow-y-auto rounded-[20px] bg-white p-4 shadow-card"
          style={style}
          onPointerDown={countdown ? holdNext : undefined}
          onPointerUp={countdown ? releaseNext : undefined}
          onPointerCancel={countdown ? releaseNext : undefined}
          onPointerLeave={countdown ? releaseNext : undefined}
          onScroll={checkBelow}
        >
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            {card.authorHandle ? (
              <Link href={`/u/${card.authorHandle}`} data-nodrag className="flex min-w-0 items-center gap-2 py-1 hover:underline" aria-label={`${handle}'s profile`}>
                <AuthorDot handle={handle} image={card.authorImage} tone={TONE_CLASSES[avatarTone].solid} />
                <span className="truncate">
                  {handle}
                  <ExpertBadge tier={card.authorTier} className="ml-1" />
                  {parentOf && ` · ${parentOf}`}
                </span>
              </Link>
            ) : (
              <>
                <AuthorDot handle={handle} image={card.authorImage} tone={TONE_CLASSES[avatarTone].solid} />
                <span className="truncate">
                  {handle}
                  <ExpertBadge tier={card.authorTier} className="ml-1" />
                  {parentOf && ` · ${parentOf}`}
                </span>
              </>
            )}
            {topics && card.topic && (
              <span className="ml-auto">
                <TopicBadge topic={card.topic} />
              </span>
            )}
            <span className={cn("shrink-0", !(topics && card.topic) && "ml-auto")}>{timeLeft(card.deadline)}</span>
          </div>
          <h1 className={`mt-3 ${titleSizeClass(card.title)}`} data-tour="question">
            <Link href={`/b/${card.slug}?src=feed`} data-nodrag className="hover:underline">
              {card.title}
            </Link>
          </h1>
          {card.context && <DeckStory key={card.id} text={card.context} onResize={checkBelow} />}

          {/* The story always shows (up to 10 lines, Alex Dec 3 2026), so the A/B tiles keep a tappable minimum height and the card scrolls if both don't fit. */}
          <div ref={optsRef} className="relative mt-3 min-h-[180px] flex-1 shrink-0">
            {!grab && !winner && (
              <span
                aria-hidden
                className="vs-badge pointer-events-none absolute left-1/2 top-1/2 z-20 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white font-display text-[18px] italic shadow-[0_6px_16px_rgba(0,0,0,0.18)]"
              >
                vs
              </span>
            )}
            {(["A", "B"] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="absolute inset-y-0 h-full max-h-full overflow-hidden touch-none rounded-[14px] p-0 shadow-photo will-change-transform"
                style={photoStyle(s)}
                data-tour={s === "A" ? "option-a" : "option-b"}
                aria-label={`Vote for ${s === "A" ? card.labelA : card.labelB}`}
                aria-pressed={voted === s}
                onPointerDown={(e) => {
                  if (fly || thrown || voted || gated || e.button > 0) return;
                  startDrag(s, e);
                }}
                onClick={() => {
                  if (justDragged.current) return;
                  if (!thrown) pick(s, "tap");
                }}
              >
                <OptionFace
                  side={s}
                  label={s === "A" ? card.labelA : card.labelB}
                  description={s === "A" ? card.descA : card.descB}
                  image={s === "A" ? card.imageA : card.imageB}
                  ring={winner === s}
                  hot={!!grab && grab.side !== s && armed}
                  big
                  quiet={winner === s && !!result}
                  className="absolute inset-0"
                >
                  {winner === s && result && (
                    <ResultBars
                      big
                      side={s}
                      everyone={result}
                      experts={card.expert}
                      likeYou={likeYou}
                      onUnlock={(q) => setAbout({ id: q })}
                      onPhoto={!!(s === "A" ? card.imageA : card.imageB)}
                    />
                  )}
                </OptionFace>
                {grab?.side === s && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-1/3 z-30 -translate-x-1/2 -rotate-6 whitespace-nowrap rounded-lg border-2 bg-black/55 px-2.5 py-1 text-[13px] font-bold uppercase tracking-wider text-white"
                    style={{ borderColor: "#fff", opacity: Math.min(1, Math.abs(grab.dx) / ((cardRef.current?.offsetWidth ?? 360) * AWAY_FRAC)) }}
                  >
                    Not this
                  </span>
                )}
              </button>
            ))}
            {!grab &&
              !thrown &&
              (["A", "B"] as const).map(
                (s) =>
                  (s === "A" ? card.imageA : card.imageB) &&
                  !winner && (
                    <PhotoFlag
                      key={s}
                      battleId={card.id}
                      side={s}
                      label={s === "A" ? card.labelA : card.labelB}
                      onFlagged={afterFlag}
                      className={s === "A" ? "right-[calc(50%+0.625rem)]" : undefined}
                    />
                  ),
              )}
          </div>

          {winner ? (
            countdown ? (
              <NextBattleIn total={countdown.total} paused={countdown.paused} left={() => nextTimer.current?.left ?? 0} at={() => nextTimer.current?.at ?? Date.now()} />
            ) : (
              <div className="mt-3 h-[38px]" />
            )
          ) : (
            <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
              <span>Tap your pick, or swipe the other one away</span>
              <button type="button" data-nodrag data-tour="skip" className="btn-ghost !px-2 !py-1 text-[13px] text-ink" onClick={skip}>
                Skip
              </button>
            </div>
          )}
          {below != null && !winner && (
            <button
              type="button"
              data-nodrag
              style={{ bottom: below + 4 }}
              className="sticky z-30 mx-auto -mb-1 mt-2 flex shrink-0 items-center gap-1 rounded-full bg-[#7fe7ff] px-3.5 py-1.5 text-[13px] font-semibold text-[#141033] shadow-button"
              onClick={() => optsRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })}
            >
              <ChevronDown className="size-4 animate-bounce" aria-hidden />
              Scroll to pick
            </button>
          )}
        </article>
      </div>
    </div>
  );
}

/**
 * The battle's story under the title: shown in full up to 10 lines (Alex, Dec 3 2026: the story is the context and must be
 * readable); longer ones get "More" to open the rest in place.
 */
function DeckStory({ text, onResize }: { text: string; onResize: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => {
      setLong(el.scrollHeight > el.clientHeight + 1);
      onResize();
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open, onResize]);
  useEffect(() => {
    if (open) onResize();
  }, [open, onResize]);
  return (
    <div className="mt-1 shrink-0">
      <p ref={ref} className={cn("whitespace-pre-line text-[14px] leading-[1.4] text-zinc-600", !open && "line-clamp-10")}>
        {text}
      </p>
      {long && !open && (
        <button type="button" data-nodrag className="mt-0.5 text-[13px] font-semibold text-ink underline underline-offset-2" onClick={() => setOpen(true)}>
          More
        </button>
      )}
    </div>
  );
}

/** Poster's avatar on a deck card: their photo, else their initial. */
function AuthorDot({ handle, image, tone }: { handle: string; image: string | null; tone: string }) {
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" className="size-5 shrink-0 rounded-full object-cover" />
  ) : (
    <span className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]", tone)} aria-hidden>
      {handle.replace(/^@/, "")[0]?.toUpperCase()}
    </span>
  );
}

/**
 * Under a result: a countdown bar to the next battle and "Hold to keep seeing the results" (pressing and holding the card pauses
 * it; Alex, Dec 2 2026). The bar is one CSS animation that pauses with the timer, so it never drifts from it.
 */
function NextBattleIn({ total, paused, left, at }: { total: number; paused: boolean; left: () => number; at: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, [paused]);
  const remaining = paused ? left() : Math.max(0, left() - (Date.now() - at()));
  return (
    <div className="mt-3" aria-live="off">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface">
        <div
          className="h-full rounded-full bg-a"
          style={{ animation: `cp-countdown ${total}ms linear forwards`, animationPlayState: paused ? "paused" : "running" }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-zinc-500">
        <span className="shrink-0">{paused ? "Paused" : `Next battle in ${Math.max(1, Math.ceil(remaining / 1000))}s`}</span>
        <span className="inline-flex items-center gap-1 text-right font-semibold text-ink">
          <Pause className="size-3.5" aria-hidden /> {paused ? "Let go to continue" : "Hold to keep seeing the results"}
        </span>
      </div>
    </div>
  );
}
