import { test, expect, type Page, type Browser } from "@playwright/test";
import { pickArm, type GateArm } from "../../src/server/services/gate-test-rules";
import { ECONOMY_DEFAULTS } from "../../src/lib/constants";
import { inHoldout } from "../../src/server/services/ranking";
import { promoPosition } from "../../src/lib/pickbot-promo";
import { pickTopicsArm } from "../../src/server/services/topics-test-rules";

/** Free votes before the sign-up gate, and group B's dialog repeat (default config). */
const FREE = ECONOMY_DEFAULTS.guestVoteLimit;
/** A tiny valid PNG for upload tests. */
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const EVERY = ECONOMY_DEFAULTS.softGateEvery;

/** Casts `n` new votes through the API as this page's visitor (refetching the feed as it runs out); returns the responses. */
async function apiVotes(page: Page, n: number) {
  const out: { slug: string; status: number; body: { softGate?: boolean; gatePrompt?: boolean } | null }[] = [];
  while (out.length < n) {
    const items = (await page.request.get("/api/feed?limit=20").then((r) => r.json())).items as { slug: string }[];
    const fresh = items.filter((it) => !out.some((o) => o.slug === it.slug));
    if (!fresh.length) break;
    for (const it of fresh.slice(0, n - out.length)) {
      const r = await page.request.post(`/api/battles/${it.slug}/vote`, { data: { side: "A" } });
      out.push({ slug: it.slug, status: r.status(), body: r.ok() ? await r.json() : null });
      if (!r.ok()) return out;
    }
  }
  return out;
}

// Requires DEV_LOGIN=true and no AUTH_RESEND_KEY on the server, so the sign-in code is shown on screen.
const stamp = Date.now().toString(36);

/**
 * A fresh signed-out browser pinned to a sign-up gate test group: its device cookie is chosen so the (deterministic)
 * assignment lands in `arm`. Assumes the default gateTestPct of 50.
 */
let guests = 0;
const salt = Math.random().toString(36).slice(2, 8);
async function guestIn(browser: Browser, baseURL: string | undefined, arm: GateArm, opts: { mind?: boolean; topics?: boolean; postgate?: boolean; gate6?: string } = {}) {
  const n = ++guests; // a new browser every call
  let id = "";
  // …and outside the about-you cards holdout, so the deck asks its questions.
  // …and outside the about-you cards and profile bar holdouts, so the deck asks its questions and shows the bar.
  for (
    let i = 0;
    !id ||
    pickArm(id, 50) !== arm ||
    inHoldout(`about:${id}`, ECONOMY_DEFAULTS.aboutHoldoutPct) ||
    inHoldout(`pbar:${id}`, ECONOMY_DEFAULTS.profileBarHoldoutPct) ||
    // "What's on your mind" card (vote 3): only where a test asks for it; elsewhere a browser in its holdout.
    inHoldout(`mind:${id}`, ECONOMY_DEFAULTS.mindHoldoutPct) !== !opts.mind ||
    // Topics A/B test: only browsers with "topics" in the id can join it under e2e; pin those into the topics group.
    (!!opts.topics && pickTopicsArm(id, ECONOMY_DEFAULTS.topicsTestPct) !== "topics");
    i++
  )
    // "postgate" in the id puts the browser in the post-to-keep-voting wall group under e2e (services/post-gate.ts).
    // "gate6_<group>" pins the gate timing × email lock test group (services/gate-email.ts).
    id = `d_e2e${opts.topics ? "topics" : ""}${opts.postgate ? "postgate" : ""}${opts.gate6 ? `gate6_${opts.gate6}_` : ""}${stamp}${salt}${arm}${n}x${i}`;
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "pt_vid", value: id, url: baseURL ?? "http://localhost:3000" }]);
  await ctx.addInitScript(() => localStorage.setItem("cp_tour_v1", "seen"));
  return ctx;
}

async function login(page: Page, email: string) {
  await page.goto("/signin");
  await page.getByLabel("Your email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const hint = await page.getByText(/Dev mode: your code is \d{6}/).textContent();
  await page.getByLabel("Code").fill(hint!.match(/\d{6}/)![0]);
  await page.getByRole("button", { name: "Verify" }).click();
  // New accounts continue to the username step; the tests finish setup on /onboarding instead.
  await expect(page.getByLabel(/Pick a username/)).toBeVisible();
}

async function onboard(page: Page, handle: string) {
  if (!page.url().includes("/onboarding")) await page.goto("/onboarding");
  await page.getByLabel("Display name").fill(handle);
  await page.getByLabel("Username").fill(handle);
  await page.getByLabel("ZIP code").fill("10001");
  await page.getByRole("button", { name: "Male", exact: true }).click();
  await page.getByRole("button", { name: "25–34" }).click();
  await page.getByRole("button", { name: "Yes" }).click();
  await page.getByRole("button", { name: "5–8" }).click();
  await page.getByText("I’m 18 or older").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Got it — let’s go" }).click();
}

async function newUser(browser: Browser, name: string) {
  const ctx = await browser.newContext();
  // Skip the first-visit tutorial overlay on /vote; it would block taps.
  await ctx.addInitScript(() => localStorage.setItem("cp_tour_v1", "seen"));
  const page = await ctx.newPage();
  await login(page, `${name}-${stamp}@test.dev`);
  await onboard(page, `${name}_${stamp}`.slice(0, 20));
  return page;
}

const SHOTS = process.env.E2E_SHOTS;
async function snap(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test("post anonymously: ticked on a touchy question, Anonymous to voters, only the poster knows", async ({ browser }) => {
  const poster = await newUser(browser, "anonposter");
  const handle = `anonposter_${stamp}`.slice(0, 20);
  await poster.goto("/post");
  await poster.getByRole("button", { name: "Name for option A" }).click();
  await poster.getByLabel("Name of option A").fill("I'm right");
  await poster.getByLabel("Name of option B").fill("He's right");
  await poster.getByLabel(/The story/).fill("Poker night was planned for weeks. Her party was set two days before.");
  await snap(poster, "flow-1-options");
  await poster.getByRole("button", { name: "Continue" }).click();
  // "Ready to post": smart defaults summary.
  const sheet = poster.getByRole("dialog", { name: "Ready to post" });
  await expect(sheet.getByRole("button", { name: /Your name/ })).toBeVisible(); // "I'm right or He's right?" isn't touchy
  await expect(sheet.getByRole("button", { name: "Publish & share" })).toBeInViewport(); // the green button is always on screen
  await poster.waitForTimeout(400); // let the sheet finish sliding up
  await snap(poster, "flow-2-ready-default");
  await sheet.getByRole("button", { name: "Edit the question" }).click();
  await sheet.getByLabel("Question").fill(`My husband skipped my mom's birthday for poker. Who's right? ${stamp}`);
  await snap(poster, "flow-3-edit-question");
  await sheet.getByRole("button", { name: "Next" }).click(); // → Topic
  await snap(poster, "flow-4-topic");
  await sheet.getByRole("button", { name: "Couples" }).click(); // → Post anonymously?
  await expect(sheet.getByRole("radio", { name: /Anonymous/ })).toHaveAttribute("aria-checked", "true"); // touchy words picked it
  await snap(poster, "flow-5-anonymous");
  await sheet.getByRole("radio", { name: /Anonymous/ }).click(); // → Who should answer?
  await expect(sheet.getByRole("group", { name: "Who can vote" }).getByRole("button", { name: "Friends", exact: true })).toHaveCount(0); // friends-only would give it away
  await snap(poster, "flow-6-who");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet.getByRole("button", { name: /🕶 Anonymous/ })).toBeVisible();
  await snap(poster, "flow-7-ready-final");
  await sheet.getByRole("button", { name: "Publish & share" }).click();
  await poster.waitForURL(/\/b\/[A-Za-z0-9]{8}\/published/);
  await snap(poster, "flow-8-published");
  await poster.getByRole("link", { name: "View my battle" }).click();
  await poster.waitForURL(/\/b\/[A-Za-z0-9]{8}$/);
  const url = poster.url().split("?")[0];
  await expect(poster.getByText(/Posted anonymously · only you can see it/)).toBeVisible();
  await snap(poster, "flow-9-owner");

  // A voter sees "Anonymous", with no link to the poster's profile.
  const voter = await newUser(browser, "anonvoter");
  await voter.goto(url);
  await expect(voter.locator("header").getByText(/Anonymous/).first()).toBeVisible();
  await expect(voter.locator(`a[href="/u/${handle}"]`)).toHaveCount(0);
  await expect(voter.getByText(handle)).toHaveCount(0);
  await snap(voter, "flow-10-voter");

  // Not on the poster's public profile; still in their own Your battles.
  await voter.goto(`/u/${handle}`);
  await expect(voter.getByText(/My husband skipped/)).toHaveCount(0);
  await poster.goto("/you");
  await expect(poster.getByText(/Posted anonymously · only you know/).first()).toBeVisible();
  await snap(poster, "anon-04-your-battles");
});

test("post → vote (anon + signed in) → close the loop → called it", async ({ browser }) => {
  // Poster creates a battle: options first, then the review sheet
  const poster = await newUser(browser, "poster");
  await poster.goto("/post");
  await expect(poster.getByRole("button", { name: "Continue" })).toBeDisabled();
  await poster.getByRole("button", { name: "Name for option A" }).click();
  await poster.getByLabel("Name of option A").fill("Lego Art Set");
  await poster.getByLabel("Name of option B").fill("Paint easel");
  await poster.getByLabel(/The story/).fill("Loves art, budget ~$50");
  await snap(poster, "01-new-battle");
  await poster.getByRole("button", { name: "Continue" }).click();
  const sheet = poster.getByRole("dialog", { name: "Ready to post" });
  await expect(sheet.getByText(/Category/)).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /Your name/ })).toBeVisible(); // a gift question isn't touchy
  await expect(sheet.getByRole("checkbox")).toHaveCount(0); // data use lives in Settings now
  await sheet.getByRole("button", { name: "Edit the question" }).click();
  await expect(sheet.getByLabel("Question")).toHaveValue("Lego Art Set or Paint easel?");
  await expect(sheet.getByLabel(/Post as/)).toHaveCount(0); // admin-only
  await expect(sheet.getByLabel(/The story/)).toHaveCount(0); // asked on the options step now
  await sheet.getByLabel("Question").fill(`Gift for my 6 y/o ${stamp}`);
  await expect(sheet.getByText(/Kid’s age/)).toHaveCount(0);
  await sheet.getByRole("button", { name: /Who should answer/ }).click();
  await sheet.getByRole("button", { name: "Parents", exact: true }).click();
  await sheet.getByRole("button", { name: "5–8" }).click();
  await sheet.getByRole("button", { name: "Next" }).click(); // → Voting closes in
  await sheet.getByRole("button", { name: "1 hour" }).click();
  await snap(poster, "02-review");
  await sheet.getByRole("button", { name: "Publish & share" }).click();
  await poster.waitForURL(/\/b\/[A-Za-z0-9]{8}\/published/);
  await expect(poster.getByRole("heading", { name: "Your battle is live" })).toBeVisible();
  await expect(poster.getByText("Get answered faster")).toBeVisible();
  await snap(poster, "03-published");
  await poster.getByRole("link", { name: "View my battle" }).click();
  await poster.waitForURL(/\/b\/[A-Za-z0-9]{8}$/);
  const url = poster.url().split("?")[0];
  await expect(poster.getByRole("link", { name: /priority points/ })).toBeVisible(); // ⚡ pill

  // Anonymous voter: results hidden until vote, then shown (A-4, A-6)
  const anonCtx = await browser.newContext();
  const anon = await anonCtx.newPage();
  await anon.goto(url);
  await expect(anon.getByText("Tap to vote")).toBeVisible();
  await anon.waitForTimeout(1600);
  await anon.getByRole("button", { name: "Vote for Lego Art Set" }).click();
  await expect(anon.getByText(/^1\s*vote/)).toBeVisible();
  await anon.reload();
  await expect(anon.getByRole("button", { name: "Vote for Lego Art Set" })).toHaveAttribute("aria-pressed", "true");

  // Two signed-in voters earn points (quality vote + reason)
  const v1 = await newUser(browser, "voter1");
  await v1.goto(url);
  await v1.waitForTimeout(1700);
  await v1.getByRole("button", { name: "Vote for Lego Art Set" }).click();
  await expect(v1.getByText(/thanks for helping/)).toBeVisible();
  await v1.getByLabel("Reason for your vote").fill("Building plus art is the best combo");
  await v1.getByRole("button", { name: "Add" }).click();
  await expect(v1.getByText(/for adding a reason/)).toBeVisible();

  const v2 = await newUser(browser, "voter2");
  await v2.goto(url);
  await v2.waitForTimeout(1700);
  await v2.getByRole("button", { name: "Vote for Paint easel" }).click();
  // A typed reason earns the reason bonus (no suggested chips since Nov 25)
  await v2.getByLabel("Reason for your vote").fill("She paints every single day already");
  await v2.getByRole("button", { name: "Add" }).click();
  await expect(v2.getByText(/for adding a reason/)).toBeVisible();
  await expect(v2.getByText(/^3\s*votes/)).toBeVisible();

  // Owner results: relevance line, top reasons, sticky close-the-loop
  await poster.reload();
  await expect(poster.getByText(/3 votes · \d+ from parents of 5–8 year olds/)).toBeVisible();
  await expect(poster.getByText("Top reasons")).toBeVisible();
  await snap(poster, "04-results");
  await poster.getByRole("link", { name: /Decided\? Close the loop/ }).click();
  await poster.waitForURL(url + "/report");

  // Close the loop
  await expect(poster.getByText(/Voters said Lego Art Set · 67% of 3 votes/)).toBeVisible();
  await poster.getByRole("button", { name: "Picked Lego Art Set" }).click();
  // No "How did it go?" step (Alex, Dec 4): picking the winner is enough to continue.
  await expect(poster.getByRole("button", { name: /Went well/ })).toHaveCount(0);
  await poster.getByLabel(/Anything to add/).fill("She played with it all weekend long!");
  await snap(poster, "05-close-loop");
  await poster.getByRole("button", { name: /Share the outcome/ }).click();
  await expect(poster.getByText(/Loop closed — thank you/)).toBeVisible();
  await poster.waitForURL(/\/you$/);
  await expect(poster.getByText(/Loop closed · picked Lego Art Set/)).toBeVisible();
  // Ledger shows the reward
  await expect(poster.getByText(/^Closed the loop/)).toBeVisible();
  await expect(poster.getByText("Closed within 48h")).toBeVisible();
  await snap(poster, "06-you");
  await poster.goto(url);
  await expect(poster.getByText("Loop closed", { exact: true })).toBeVisible();

  // Voter 1 called it
  await v1.goto("/activity");
  // The notification (Updates starts open) …
  await expect(v1.getByRole("link", { name: /You called it/ })).toBeVisible();
  // … and the Votes history shows the battle with the voter's pick.
  await v1.getByText("Votes", { exact: true }).click();
  await expect(v1.getByText(/You picked/).first()).toBeVisible();
  await v1.goto("/you");
  await expect(v1.getByText("Called it!")).toBeVisible();
});

test("vote stack: tap to vote, scores, auto-advance, skip", async ({ browser }) => {
  const p = await newUser(browser, "swiper");
  await p.goto("/vote");
  const card = p.locator("main article").first();
  const title1 = await card.getAttribute("aria-label");
  await snap(p, "07-vote-stack");
  await p.waitForTimeout(1600);
  await p.getByRole("button", { name: /^Vote for/ }).first().click();
  await expect(card.getByText(/\d+%/).first()).toBeVisible();
  await snap(p, "08-vote-voted");
  // The next battle comes up by itself after the scores show.
  await expect.poll(() => p.locator("main article").first().getAttribute("aria-label"), { timeout: 5000 }).not.toEqual(title1);
  const title2 = await p.locator("main article").first().getAttribute("aria-label");
  await p.getByRole("button", { name: "Skip" }).click();
  await p.waitForTimeout(500);
  expect(await p.locator("main article").first().getAttribute("aria-label")).not.toEqual(title2);
});

test("homepage: anonymous one-tap vote", async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto("/");
  await expect(p.getByText("Ask people like you.")).toBeVisible();
  await expect(p.getByText("Tap one to vote · no account needed")).toBeVisible();
  await snap(p, "09-home");
  await p.waitForTimeout(1600);
  await p.getByRole("button", { name: /^Vote for/ }).first().click();
  await expect(p.getByText(/Counted\. \d+ (people|person) weighed in/)).toBeVisible();
});

test("homepage hero: votes count toward the free votes, then sign-up (Alex, Nov 24)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control");
  const p = await ctx.newPage();
  await p.goto("/vote");
  // Use most of the free votes elsewhere, then the last two on the homepage hero.
  const used = await apiVotes(p, FREE - 2);
  test.skip(used.length < FREE - 2, "not enough open battles");
  await p.goto("/");
  const hero = p.locator('[data-track="hero_card"]');
  const seen = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const title = (await hero.locator("h2").first().innerText()).trim();
    expect(seen.has(title)).toBe(false); // no repeats
    seen.add(title);
    await hero.getByRole("button", { name: /^Vote for/ }).first().click();
    await expect(hero.getByText(/Counted\. \d+ (people|person) weighed in/)).toBeVisible();
    await expect(hero.locator("h2").first()).not.toHaveText(title, { timeout: 8000 });
  }
  await hero.getByRole("button", { name: /^Vote for/ }).first().click();
  await expect(p.getByRole("dialog", { name: "Sign up to keep voting" })).toBeVisible();
});

// Sign-up gate test closed Dec 4 2026 (A rolled out, gateTestPct 0), so no browser lands in B. Re-enable if it restarts.
test.skip("sign-up gate test, group B: a closable dialog after the free votes and every few after, never blocked", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "soft");
  const page = await ctx.newPage();
  await page.goto("/vote");
  const n = FREE + EVERY + 1;
  const votes = await apiVotes(page, n);
  test.skip(votes.length < n, "not enough open battles");
  for (const v of votes) {
    expect(v.status).toBe(200); // never the 401 wall
    expect(v.body?.softGate).toBe(true);
  }
  expect(votes.flatMap((v, i) => (v.body?.gatePrompt ? [i + 1] : []))).toEqual([FREE, FREE + EVERY]);
  // In the deck: past the free votes there's no wall; the next prompt vote opens the closable dialog.
  await page.reload();
  await expect(page.getByRole("region", { name: "Sign up to keep voting" })).toHaveCount(0);
  const more = await apiVotes(page, EVERY - 2);
  test.skip(more.length < EVERY - 2, "not enough open battles");
  await page.reload();
  await expect(page.getByText("Keep voting, or sign up to save your picks.")).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: /^Vote for/ }).first().click();
    await expect(page.getByRole("dialog", { name: "Sign up, or keep voting" })).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("button", { name: "Not now, keep voting" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("profile bar: counts deck votes, explains itself, asks a missing question (Pickbot Phase 0)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control");
  const p = await ctx.newPage();
  await p.goto("/vote");
  const bar = p.getByTestId("profile-bar");
  await expect(bar.getByText("Profile 0/30")).toBeVisible();
  await expect(bar.getByText("+4 about you")).toBeVisible();
  await p.getByRole("button", { name: /^Vote for/ }).first().click();
  await expect(bar.getByText("Profile 1/30")).toBeVisible();
  await bar.getByRole("button", { name: /Profile 1\/30/ }).click();
  await expect(bar.getByText("29 more battles to your full profile")).toBeVisible();
  await expect(bar.getByText("A complete profile unlocks")).toBeVisible();
  await snap(p, "profile-bar-open");
  await bar.getByRole("button", { name: "Answer" }).first().click();
  const card = p.getByRole("article", { name: /About you: I'm a…/ });
  await card.getByRole("button", { name: "Woman" }).click();
  await expect(card).toBeHidden();
  await expect(bar.getByText("+3 about you")).toBeVisible();
  await snap(p, "profile-bar");
  await ctx.close();
});

test("about-you cards: a question after vote 2, answers stick, skip works (Nov 25)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control");
  const page = await ctx.newPage();
  await page.goto("/vote");
  const pickOne = async () => {
    const title = (await page.locator("article.deck-card h1").first().innerText()).trim();
    await expect(async () => {
      await page.getByRole("button", { name: /^Vote for/ }).first().click();
      await expect(page.locator("article.deck-card h1").first()).not.toHaveText(title, { timeout: 7000 });
    }).toPass({ timeout: 20_000 });
  };
  await pickOne();
  await pickOne();
  const card = page.getByRole("article", { name: /About you/ });
  await expect(card.getByText("I'm a…")).toBeVisible();
  await card.getByRole("button", { name: "Woman" }).click();
  await expect(card).toHaveCount(0);
  await pickOne();
  await pickOne();
  await expect(card.getByRole("button", { name: "25–34" })).toBeVisible(); // six equal slices, shuffled
  await expect(card.getByRole("button")).toHaveCount(7); // 6 answers + Skip
  await card.getByRole("button", { name: "Skip" }).click();
  await expect(card).toHaveCount(0);
  const me = await page.request.get("/api/signup-prefill").then((r) => r.json());
  expect(me).toMatchObject({ sex: "FEMALE", ageRange: null });
});

test("what's on your mind: one tap at vote 3, then the personality map sign-up with only what's missing (Nov 26)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { mind: true });
  const page = await ctx.newPage();
  await page.goto("/vote");
  const before = await apiVotes(page, 2);
  test.skip(before.length < 2, "not enough open battles");
  await page.reload();
  await page.getByRole("button", { name: /^Vote for/ }).first().click();
  const card = page.getByTestId("mind-card");
  await expect(card.getByText("What’s on your mind this week?")).toBeVisible({ timeout: 8000 });
  await expect(card.getByRole("button")).toHaveCount(8); // 6 topics + Other + Skip
  await snap(page, "mind-card");
  // "Other" opens a text box (Alex, Nov 26); Back returns to the topics.
  await card.getByRole("button", { name: "Other…" }).click();
  await card.getByLabel("What’s on your mind").fill("my sister's wedding");
  await snap(page, "mind-other");
  await card.getByRole("button", { name: "Show me battles about it" }).click();
  await expect(card).toHaveCount(0);
  // A run of votes with it in mind, then the sign-up nudge (mindNudgeAfter = 8 votes since the pick).
  const run = await apiVotes(page, ECONOMY_DEFAULTS.mindNudgeAfter - 1);
  test.skip(run.length < ECONOMY_DEFAULTS.mindNudgeAfter - 1, "not enough open battles");
  await page.reload();
  await page.getByRole("button", { name: /^Vote for/ }).first().click();
  const nudge = page.getByTestId("mind-nudge");
  await expect(nudge.getByText("We’re starting to really understand you.")).toBeVisible({ timeout: 8000 });
  await snap(page, "mind-nudge");
  await nudge.getByRole("button", { name: "See my personality map" }).click();
  const dialog = page.getByRole("dialog", { name: "Sign up, or keep voting" });
  await expect(dialog.getByText("Your personality map is ready.")).toBeVisible();
  await expect(dialog.getByLabel("ZIP code")).toHaveCount(0); // ZIP is inferred, never asked
  await dialog.getByLabel("Your email").fill(`mind-${stamp}@test.dev`);
  await expect(dialog.getByRole("button", { name: "Email me a code" })).toBeDisabled(); // sex + age missing
  await dialog.getByRole("button", { name: "Woman" }).click();
  await dialog.getByRole("button", { name: "25–34" }).click();
  await expect(dialog.getByRole("button", { name: "Email me a code" })).toBeEnabled();
  await snap(page, "mind-signup");
  await ctx.close();
});

test("topics test: chips above the deck, a topic narrows it, homepage tiles open it (Alex, Nov 27)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { topics: true });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByTestId("home-topics")).toBeVisible();
  await page.goto("/vote");
  const chips = page.getByTestId("topic-chips");
  await expect(chips).toBeVisible();
  await expect(chips.getByRole("button", { name: "Mix" })).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: "Couples" }).click();
  await expect(chips.getByRole("button", { name: "Couples" })).toHaveAttribute("aria-pressed", "true");
  // Every card in the deck is now a Couples battle (or the topic's end card when there are none).
  const badge = page.locator(".deck-card").getByTestId("topic-badge");
  await expect(badge.or(page.getByTestId("topic-empty")).first()).toBeVisible();
  if (await badge.count()) await expect(badge.first()).toHaveText("Couples");
  // The topic is remembered for the next visit.
  await page.goto("/vote");
  await expect(page.getByTestId("topic-chips").getByRole("button", { name: "Couples" })).toHaveAttribute("aria-pressed", "true");
  // The old deck (control group) has no chips.
  const old = await guestIn(browser, baseURL, "control");
  const p2 = await old.newPage();
  await p2.goto("/vote");
  await expect(p2.locator(".deck-card").first()).toBeVisible();
  await expect(p2.getByTestId("topic-chips")).toHaveCount(0);
  await ctx.close();
  await old.close();
});

test("non-admin cannot post as another user", async ({ browser }) => {
  const p = await newUser(browser, "notadmin");
  const res = await p.request.post("/api/battles", {
    data: { title: "Red or blue?", deadlineHours: 24, options: [{ label: "Red" }, { label: "Blue" }], postAs: "someone_else" },
  });
  expect(res.status()).toBe(403);
});

test("non-admin gets 404 on /admin (A-20)", async ({ browser }) => {
  const p = await newUser(browser, "nonadmin");
  const res = await p.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("contact form: terms link → form → thank-you", async ({ page }) => {
  await page.goto("/legal/terms");
  await page.getByRole("link", { name: "Contact the crowdpick.ai team" }).click();
  await page.waitForURL("**/contact");
  await page.getByLabel("Email").fill(`contact-${stamp}@test.dev`);
  await page.getByLabel("Message").fill("Testing the contact form end to end.");
  await page.waitForTimeout(2600); // the form ignores submits faster than a human could type
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Thanks, we got your message")).toBeVisible();
});

test("guest gate: free votes, then sign up with an emailed code (needs DEV_LOGIN, no Resend key)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control");
  const page = await ctx.newPage();
  await page.goto("/vote");
  const votes = await apiVotes(page, FREE + 1);
  test.skip(votes.length < FREE + 1, "not enough open battles");
  expect(votes.slice(0, FREE).every((v) => v.status === 200)).toBe(true);
  expect(votes[FREE].status).toBe(401); // one past the free votes: the wall
  // About-you answers given as a guest prefill the one-tap sign-up card and land on the account.
  for (const [question, answer] of [["sex", "FEMALE"], ["age", "AGE_35_44"]])
    expect((await page.request.post("/api/me/about", { data: { question, answer } })).ok()).toBe(true);
  await page.reload();
  const gate = page.getByRole("region", { name: "Sign up to keep voting" });
  await expect(gate.getByText("You’re all set. Just confirm.")).toBeVisible();
  await expect(gate.getByText(`Save your ${FREE} picks`)).toBeVisible();
  await expect(gate.getByText("Woman · 35–44")).toBeVisible();
  await gate.getByLabel("Your email").fill(`gate-${stamp}@test.dev`);
  await expect(gate.getByText(`@gate`)).toBeVisible(); // username follows the email
  await gate.getByRole("button", { name: "Email me a code" }).click();
  const code = (await gate.getByText(/Dev mode: your code is/).innerText()).match(/\d{6}/)![0];
  await gate.getByLabel("Code").fill(code);
  await gate.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL(/\/vote/);
  await expect(page.getByText(/to High priority|Top priority/)).toBeVisible();
  const me = await page.request.get("/api/me/quick-profile").then((r) => r.json());
  expect(me).toMatchObject({ complete: true, sex: "FEMALE", ageRange: "AGE_35_44" });
  // Guest votes carried over: none of the voted battles come back.
  const after = (await page.request.get("/api/feed").then((r) => r.json())).items as { slug: string }[];
  const votedSlugs = new Set(votes.slice(0, FREE).map((v) => v.slug));
  expect(after.some((a) => votedSlugs.has(a.slug))).toBe(false);
});

test("vote stack: a pick is final and the other photo steps aside", async ({ browser }) => {
  const page = await newUser(browser, "changer");
  await page.goto("/vote");
  const [a, b] = await page.getByRole("button", { name: /^Vote for/ }).all();
  await a.click();
  await expect(a).toHaveAttribute("aria-pressed", "true");
  await expect(b).toHaveCSS("opacity", "0");
});

test("profile setup prefills the username from the email: name + 4 digits, 'user' for a too-short name", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, `a@${stamp}.dev`);
  await page.goto("/onboarding");
  await expect(page.getByLabel("Username")).toHaveValue(/^user\d{4}$/);
});

test("voted like you + taste twins + direct messages (policy, block, opt-out)", async ({ browser }) => {
  const a = await newUser(browser, "twin_a");
  const b = await newUser(browser, "twin_b");
  const c = await newUser(browser, "twin_c");
  const handle = (n: string) => `${n}_${stamp}`.slice(0, 20);

  // A and B pick the same side on 3 battles; C picks the other side.
  const feed = await (await a.request.get("/api/feed")).json();
  const slugs: string[] = feed.items.slice(0, 3).map((i: { slug: string }) => i.slug);
  expect(slugs.length).toBe(3);
  for (const slug of slugs) {
    for (const [p, side] of [[a, "A"], [b, "A"], [c, "B"]] as const) {
      const r = await p.request.post(`/api/battles/${slug}/vote`, { data: { side, dwellMs: 4000, source: "feed" } });
      expect(r.ok()).toBeTruthy();
    }
  }

  // Taste twins: B ranks for A at 100%, C (always disagreed) at 0%, below B.
  await a.goto("/people-like-you");
  const row = (n: string) => a.getByRole("listitem").filter({ hasText: `@${handle(n)}` });
  await expect(row("twin_b")).toContainText("100% agree");
  await expect(row("twin_c")).toContainText("0% agree");
  await snap(a, "10-people-like-you");

  // Per battle: B is listed as voting like A; C is not.
  await a.goto(`/b/${slugs[0]}/like-you`);
  await expect(a.getByRole("link", { name: handle("twin_b"), exact: true })).toBeVisible();
  await expect(a.getByRole("link", { name: handle("twin_c"), exact: true })).toHaveCount(0);
  await snap(a, "11-like-you");

  // DMs: off by default, follow first, the first message is a request the receiver accepts.
  await a.goto(`/u/${handle("twin_b")}`);
  await expect(a.getByRole("link", { name: "Send DM", exact: true })).toHaveCount(0); // not following yet
  expect((await a.request.post("/api/messages", { data: { to: handle("twin_b"), body: "hi" } })).status()).toBe(403);
  // The profile streams in behind a loading skeleton, so a click can land before React hydrates and do nothing.
  // Click until the follow sticks (aria-pressed), then the server re-render shows "Send DM". The client-side
  // router.refresh() after a follow can race the streamed profile and keep the old render, so once the follow has
  // stuck, reload to get the server's answer instead of waiting on a refresh that already happened.
  await expect(async () => {
    const follow = a.getByRole("button", { name: /^Follow/ }).first();
    if ((await follow.getAttribute("aria-pressed")) !== "true") {
      await follow.click();
      await expect(follow).toHaveAttribute("aria-pressed", "true", { timeout: 4000 });
    } else {
      await a.reload();
    }
    await expect(a.getByRole("link", { name: "Send DM", exact: true })).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 30_000 });
  await a.getByRole("link", { name: "Send DM", exact: true }).click();
  await a.waitForURL(new RegExp(`/messages/${handle("twin_b")}`));
  // A's messages are off: round trip through Settings and back.
  await a.getByRole("link", { name: "Turn on messages" }).click();
  await a.waitForURL(/\/settings\?enable=chat/);
  await expect(a.getByRole("heading", { name: "Turn on messages to continue" })).toBeVisible();
  await a.getByRole("switch", { name: /Direct messages/ }).click();
  await a.waitForURL(new RegExp(`/messages/${handle("twin_b")}$`));
  await a.getByLabel(`Message @${handle("twin_b")}`).fill("Hey, we always agree!");
  await a.getByRole("button", { name: "Send" }).click();
  await expect(a.getByText(/Request sent\. You can send more once/)).toBeVisible({ timeout: 15_000 });
  await snap(a, "12-request-sent");

  // B gets the alert; messages are off, so B is asked first, then accepts the request.
  await b.goto("/vote");
  await expect(b.getByRole("link", { name: /Messages, 1 unread/ })).toBeVisible();
  await b.goto("/messages");
  await expect(b.getByText(/1 person who follows you wants/)).toBeVisible();
  await b.getByRole("link", { name: "Yes, turn on messages" }).click();
  await b.getByRole("switch", { name: /Direct messages/ }).click();
  await b.waitForURL(/\/messages$/);
  await b.getByRole("link", { name: new RegExp(handle("twin_a")) }).click();
  await expect(b.getByText(/who follows you, wants to send you a message/)).toBeVisible();
  await expect(b.getByText("Hey, we always agree!")).toHaveCount(0); // hidden until accepted
  await snap(b, "13-request-received");
  await b.getByRole("button", { name: "Accept" }).click();
  await expect(b.getByText("Hey, we always agree!")).toBeVisible();
  await b.getByLabel(`Message @${handle("twin_a")}`).fill("Ha, great minds");
  await b.getByRole("button", { name: "Send" }).click();
  await expect(b.getByLabel(`Message @${handle("twin_a")}`)).toHaveValue("", { timeout: 15_000 });
  await expect(a.getByText("Ha, great minds")).toBeVisible({ timeout: 12_000 }); // A's thread polls
  await snap(a, "14-chat");

  // C: A doesn't follow C, so no request can be sent.
  expect((await a.request.post("/api/messages", { data: { to: handle("twin_c"), body: "hi" } })).status()).toBe(403);

  // B blocks A from the conversation menu: A can no longer send, and they disappear from each other's lists.
  b.once("dialog", (d) => d.accept());
  await b.getByRole("button", { name: "Conversation options" }).click();
  await b.getByRole("menuitem", { name: /Block/ }).click();
  await b.waitForURL(/\/messages$/);
  await expect(b.getByRole("link", { name: new RegExp(handle("twin_a")) })).toHaveCount(0);
  expect((await a.request.post("/api/messages", { data: { to: handle("twin_b"), body: "still there?" } })).status()).toBe(403);
  await a.goto(`/b/${slugs[0]}/like-you`);
  await expect(a.getByRole("link", { name: handle("twin_b"), exact: true })).toHaveCount(0);
  // Unblock again from the thread.
  await b.goto(`/messages/${handle("twin_a")}`);
  await expect(b.getByText(/You blocked this person/)).toBeVisible();
  await b.getByRole("button", { name: "Conversation options" }).click();
  await b.getByRole("menuitem", { name: /Unblock/ }).click();
  await expect(b.getByLabel(`Message @${handle("twin_a")}`)).toBeVisible();

  // B hides from "Voted like you": A no longer sees B, and B can't see the lists either.
  await b.request.post("/api/me/profile", { data: { kind: "settings", showInVoteMatches: false } });
  await a.goto(`/b/${slugs[0]}/like-you`);
  await expect(a.getByRole("link", { name: handle("twin_b"), exact: true })).toHaveCount(0);
  await b.goto("/people-like-you");
  await expect(b.getByText(/You’re hidden from “Voted like you”/)).toBeVisible();
});

test("Pickbot: every profile card first → answer → ask the crowd → better answer after 30 battles (fake AI)", async ({ browser }) => {
  test.setTimeout(180_000);
  // 10% of accounts are in the Pickbot holdout (stable per account): make a fresh one until it isn't.
  let p: Page | null = null;
  for (let i = 0; i < 4 && !p; i++) {
    const page = await newUser(browser, `asker${i}`);
    await page.goto("/ask");
    if (await page.getByLabel("Ask Pickbot").isVisible()) p = page;
  }
  test.skip(!p, "every account landed in the holdout");
  const page = p!;
  // Pickbot is a full-screen chat (own header, no app header) that keeps the bottom tab bar (Alex, Dec 4 2026).
  await expect(page.getByTestId("pickbot-chat-header")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask Pickbot" })).toBeAttached();
  await snap(page, "pickbot-01-ask");
  await page.getByLabel("Ask Pickbot").fill("Which dress for a winter wedding, the green or the burgundy?");
  await page.getByRole("button", { name: "Send" }).click();
  await page.waitForURL(/\/ask\/[^/]+$/);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

  // Onboarding gave sex, age and ZIP; Pickbot asks every other card in the chat, with no way to skip.
  const gate = page.getByTestId("pickbot-gate");
  await expect(gate).toBeVisible();
  await expect(page.getByText(/Before I answer, I need to know you a little/)).toBeVisible();
  await expect(page.getByText("Skip, just answer")).toHaveCount(0);
  await snap(page, "pickbot-02-gate");
  let cards = 0;
  while (await gate.isVisible().catch(() => false)) {
    const label = await gate.getByText(/of 10/).textContent();
    await gate.getByRole("button").first().click();
    await expect(gate.getByText(label!)).toHaveCount(0, { timeout: 10_000 });
    if (++cards > 10) throw new Error("too many cards");
  }
  expect(cards).toBe(6); // relationship, education, home, race, party, work (onboarding gave sex, age, ZIP and kids)

  // Then the answer right away: General, since the taste profile isn't at 30 yet.
  const answer = page.getByTestId("pickbot-answer").last();
  await expect(answer.getByText("The first option")).toBeVisible();
  await expect(answer.getByText("General")).toBeVisible();
  await answer.getByRole("button", { name: "Helpful", exact: true }).click();
  await expect(answer.getByRole("button", { name: "Helpful", exact: true })).toHaveAttribute("aria-pressed", "true");
  await snap(page, "pickbot-04-answer");
  // "Get answers from the crowd" was ticked when asking, so it's already posted as "Asked via Pickbot".
  const crowdBox = page.getByTestId("pickbot-crowd");
  await expect(crowdBox.getByRole("checkbox", { name: "Let the crowd decide too" })).toBeChecked();
  await expect(crowdBox.getByText(/Posted anonymously as “Asked via Pickbot”/)).toBeVisible();
  await snap(page, "pickbot-05-crowd");
  // Unticking takes it down (private); ticking again sends it.
  await crowdBox.getByRole("checkbox").uncheck();
  await expect(crowdBox.getByText("Private. Only you can see this question.")).toBeVisible();
  await crowdBox.getByRole("checkbox").check();
  await expect(crowdBox.getByText(/Posted anonymously as “Asked via Pickbot”/)).toBeVisible();

  // Then: "Want more precise answers?" with the 30-battle bar (all votes so far count) and one "Keep voting" button.
  const better = page.getByTestId("pickbot-better");
  await expect(better.getByText(/Want more precise answers, fully tailored to/)).toBeVisible();
  await expect(better.getByText(/\d+ \/ 30 battles/)).toBeVisible();
  await snap(page, "pickbot-06-better");
  await better.getByRole("button", { name: "Keep voting" }).click();
  const battles = page.getByTestId("pickbot-battles");
  const bar = battles.getByTestId("pickbot-taste-bar");
  const before = Number((await bar.getByText(/\/ 30 battles/).textContent())!.split("/")[0].trim());
  await battles.getByRole("button", { name: /^Vote for/ }).first().click();
  await expect(bar.getByText(`${before + 1} / 30 battles`)).toBeVisible();
  await snap(page, "pickbot-07-battles");

  // Reach 30 votes (through the API, like voting in the deck), then the thread gives the tailored answer.
  const need = 30 - (before + 1);
  const cast = await apiVotes(page, need);
  test.skip(cast.filter((c) => c.status === 200).length < need, "not enough open battles to reach 30");
  await page.reload();
  await expect(page.getByTestId("pickbot-answer").last().getByText("Tailored")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("pickbot-better")).toHaveCount(0);
  await snap(page, "pickbot-08-tailored");

  // The crowd battle never shows who asked; follow-ups work; history lists the question.
  // (The crowd box on the thread also says "Asked via Pickbot", so wait for the battle page itself.)
  await page.getByRole("link", { name: "See it →" }).click();
  await page.waitForURL(/\/b\/[^/]+$/);
  await expect(page.getByText(/askedviapickbot|Asked via Pickbot/).first()).toBeVisible();
  await expect(page.getByText(/asker\d_/)).toHaveCount(0);
  await page.goBack();
  await page.getByLabel("Ask a follow-up").fill("What shoes go with it?");
  await page.getByLabel("Ask a follow-up").press("Enter");
  await expect(page.getByTestId("pickbot-answer")).toHaveCount(3);
  await page.goto("/ask");
  await page.getByRole("link", { name: /Your questions/ }).click();
  await expect(page.getByRole("heading", { name: "Your questions" })).toBeVisible();
});

test("Ask Pickbot deck card: shows once, at the account's tested position (never the first 3)", async ({ browser }) => {
  test.setTimeout(240_000);
  // Find an account with Pickbot access and an early position, so the test doesn't vote 20 times.
  let page: Page | null = null;
  let at = 0;
  for (let i = 0; i < 8 && !page; i++) {
    const p = await newUser(browser, `promo${i}`);
    const me = await (await p.request.get("/api/me/export")).json();
    const pos = promoPosition(me.profile.id);
    await p.goto("/ask");
    if (pos <= 6 && (await p.getByLabel("Ask Pickbot").isVisible())) {
      page = p;
      at = pos;
    }
  }
  test.skip(!page, "no account with an early position");
  const p = page!;
  expect(at).toBeGreaterThan(3);
  await p.goto("/vote");
  const promo = p.getByTestId("pickbot-promo");
  let picks = 0;
  for (let guard = 0; guard < 40 && !(await promo.isVisible()); guard++) {
    const mindCard = p.getByTestId("mind-card");
    if (await mindCard.isVisible()) {
      await mindCard.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
      await expect(mindCard).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const asking = p.getByTestId("asking-card");
    if (await asking.isVisible().catch(() => false)) {
      await asking.getByRole("button", { name: /^(Not now|Keep voting)$/ }).click({ timeout: 3000 }).catch(() => {});
      await expect(asking).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const about = p.getByRole("article", { name: /^About you/ });
    if (await about.isVisible()) {
      await about.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
      await expect(about).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const dialog = p.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false)) {
      await dialog.getByRole("button", { name: "Keep voting" }).click();
      await p.waitForTimeout(400);
      continue;
    }
    const btn = p.getByRole("button", { name: /^Vote for/ }).first();
    if (!(await btn.isVisible())) {
      await p.waitForTimeout(400);
      continue;
    }
    await btn.click();
    picks++;
    await p.waitForTimeout(4800);
    if (picks < at) await expect(promo).toHaveCount(0);
  }
  await expect(promo.getByText("Ask Pickbot your question and get answers from our AI")).toBeVisible();
  expect(picks).toBeGreaterThanOrEqual(at);
  await snap(p, "pickbot-promo");
  await promo.getByRole("button", { name: "Keep voting" }).click();
  await expect(promo).toHaveCount(0);
  // Once per person: let the events flush, then a new visit never shows it again.
  await p.waitForTimeout(5000);
  await p.evaluate(() => sessionStorage.clear());
  await p.goto("/vote");
  for (let i = 0, guard = 0; i < at + 1 && guard < 40; guard++) {
    // Close other special cards (about-you, taste reveal) the same way a person would.
    const mindCard = p.getByTestId("mind-card");
    if (await mindCard.isVisible()) {
      await mindCard.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
      await expect(mindCard).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const asking = p.getByTestId("asking-card");
    if (await asking.isVisible().catch(() => false)) {
      await asking.getByRole("button", { name: /^(Not now|Keep voting)$/ }).click({ timeout: 3000 }).catch(() => {});
      await expect(asking).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const about = p.getByRole("article", { name: /^About you/ });
    if (await about.isVisible()) {
      await about.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
      await expect(about).toBeHidden({ timeout: 5000 }).catch(() => {});
      continue;
    }
    const dialog = p.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false)) {
      await dialog.getByRole("button", { name: "Keep voting" }).click();
      await p.waitForTimeout(400);
      continue;
    }
    const btn = p.getByRole("button", { name: /^Vote for/ }).first();
    if (!(await btn.isVisible().catch(() => false))) break;
    await btn.click();
    i++;
    await p.waitForTimeout(4800);
  }
  await expect(promo).toHaveCount(0);
});

test("post a question to keep voting: wall after 2 votes, can't vote or close it, guest posts anonymously, then votes again", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { postgate: true });
  const p = await ctx.newPage();
  await p.goto("/vote");
  const wall = p.getByTestId("post-gate");
  // Two votes go through.
  for (let i = 0; i < 2; i++) {
    const about = p.getByRole("article", { name: /^About you/ });
    if (await about.isVisible()) {
      await about.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
      await expect(about).toBeHidden({ timeout: 5000 }).catch(() => {});
    }
    await p.getByRole("button", { name: /^Vote for/ }).first().click();
    await p.waitForTimeout(4800);
  }
  // Then the wall: no way to close it, and the server refuses a 3rd vote.
  await expect(wall.getByText("Post a question to continue voting")).toBeVisible({ timeout: 10000 });
  await snap(p, "post-gate-wall");
  await p.keyboard.press("Escape");
  await expect(wall).toBeVisible();
  await expect(wall.getByRole("button", { name: /close|not now/i })).toHaveCount(0);
  const items = (await p.request.get("/api/feed?limit=20").then((r) => r.json())).items as { slug: string }[];
  const refused = await p.request.post(`/api/battles/${items[0].slug}/vote`, { data: { side: "A" } });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error.code).toBe("POST_REQUIRED");
  // The very simple form: question + two answers; guests confirm 18+ and post anonymously.
  await wall.getByRole("link", { name: "Post a question" }).click();
  await p.waitForURL(/\/post\/quick/);
  const form = p.getByTestId("quick-post");
  await snap(p, "post-gate-form");
  await form.getByLabel("Your question").fill(`Is it rude to text during a first date? ${stamp}`);
  await form.getByLabel("Option A", { exact: true }).fill("Rude");
  await form.getByLabel("Option B", { exact: true }).fill("Fine");
  // 18+ comes pre-ticked; unticking it blocks posting.
  await expect(form.getByLabel("I’m 18 or older")).toBeChecked();
  await form.getByText("I’m 18 or older").click();
  await expect(form.getByRole("button", { name: "Post and keep voting" })).toBeDisabled();
  await form.getByText("I’m 18 or older").click();
  // A photo for option A (guests can upload too).
  await form.getByLabel("Add photo for option A").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(PNG_1PX, "base64") });
  await expect(form.getByRole("img", { name: "Photo for option A" })).toBeVisible();
  await form.getByRole("button", { name: "Post and keep voting" }).click();
  const done = p.getByTestId("quick-post-done");
  await expect(done.getByText("Posted!", { exact: false })).toBeVisible();
  // The question is up, shown as Anonymous.
  const mine = (await done.getByRole("link", { name: "See my question" }).getAttribute("href"))!;
  // Optional: leave an email to hear when the results are in (just the email; the normal email + code sign-up).
  const notify = done.getByTestId("post-notify");
  await expect(notify.getByText("Get an email when the results are in?")).toBeVisible();
  await expect(notify.getByLabel("Username")).toHaveCount(0);
  // Email is the main action: the button is bright (enabled) before anything is typed; Keep voting is the quiet one.
  await expect(notify.getByRole("button", { name: "Email me a code" })).toBeEnabled();
  await expect(done.getByTestId("quick-post-keep-voting")).toHaveClass(/btn-outline/);
  await snap(p, "post-gate-notify");
  await notify.getByLabel("Your email").fill(`notify-${stamp}@test.dev`);
  await notify.getByRole("button", { name: "Email me a code" }).click();
  const code = (await notify.getByText(/Dev mode: your code is/).innerText()).match(/\d{6}/)![0];
  await notify.getByLabel("Code").fill(code);
  await notify.getByRole("button", { name: "Verify" }).click();
  await p.waitForURL(/\/vote/);
  // The question moved onto the new account: they see it as theirs (still anonymous to everyone else).
  await p.goto(mine);
  await expect(p.getByText(`Is it rude to text during a first date? ${stamp}`)).toBeVisible();
  await expect(p.getByText(/Posted anonymously/)).toBeVisible();
  // Voting works again, and the wall doesn't come back.
  const again = await p.request.post(`/api/battles/${items[1].slug}/vote`, { data: { side: "B" } });
  expect(again.status()).toBe(200);
  expect((await again.json()).postGate).toBeFalsy();
  await p.goto("/vote");
  await p.waitForTimeout(1000);
  await expect(wall).toHaveCount(0);
  await ctx.close();
});

/** Votes through the API (same cookies as the page) on battles from the feed; returns the last response body. */
async function gate6Votes(p: Page, n: number, from = 0) {
  const items = (await p.request.get("/api/feed?limit=20").then((r) => r.json())).items as { slug: string }[];
  const out: { status: number; body: { postGate?: boolean; error?: { code: string } } }[] = [];
  for (let i = from; i < from + n; i++) {
    const r = await p.request.post(`/api/battles/${items[i].slug}/vote`, { data: { side: "A" } });
    out.push({ status: r.status(), body: await r.json() });
  }
  return { out, items };
}

async function quickPost(p: Page, title: string) {
  const form = p.getByTestId("quick-post");
  await form.getByLabel("Your question").fill(title);
  await form.getByLabel("Option A", { exact: true }).fill("Yes");
  await form.getByLabel("Option B", { exact: true }).fill("No");
  await form.getByRole("button", { name: "Post and keep voting" }).click();
  await expect(p.getByTestId("quick-post-done").getByText("Posted!", { exact: false })).toBeVisible();
}

test("gate timing × email lock: wall after 3, email required after posting, can't escape, email unlocks voting", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { postgate: true, gate6: "g3_req" });
  const p = await ctx.newPage();
  await p.goto("/vote");
  // Three votes go through; the 3rd asks for the wall (not the 2nd, as in the old setup); the 4th is refused.
  const { out, items } = await gate6Votes(p, 4);
  expect(out.map((o) => o.status)).toEqual([200, 200, 200, 403]);
  expect(out.map((o) => !!o.body.postGate)).toEqual([false, false, true, false]);
  expect(out[3].body.error?.code).toBe("POST_REQUIRED");
  await p.goto("/vote");
  const wall = p.getByTestId("post-gate");
  await expect(wall.getByText("Post a question to continue voting")).toBeVisible({ timeout: 6000 });
  await wall.getByRole("link", { name: "Post a question" }).click();
  await p.waitForURL(/\/post\/quick/);
  await quickPost(p, `Should I tell my sister her boyfriend is rude? ${stamp}`);
  // Required: the email box, and no way out (no Keep voting, no See my question).
  const done = p.getByTestId("quick-post-done");
  const box = done.getByTestId("post-notify-required");
  await expect(box.getByText("Enter your email to keep voting")).toBeVisible();
  await expect(done.getByTestId("quick-post-keep-voting")).toHaveCount(0);
  await expect(done.getByRole("link", { name: "See my question" })).toHaveCount(0);
  await snap(p, "gate6-email-required");
  // Going around it doesn't work: the Vote page opens an email wall that can't be closed, and the server refuses votes.
  await p.goto("/vote");
  const lock = p.getByTestId("email-gate");
  await expect(lock.getByText("Enter your email to keep voting")).toBeVisible({ timeout: 6000 });
  await p.keyboard.press("Escape");
  await expect(lock).toBeVisible();
  await expect(lock.getByRole("button", { name: /close|not now/i })).toHaveCount(0);
  await snap(p, "gate6-email-wall");
  const refused = await p.request.post(`/api/battles/${items[5].slug}/vote`, { data: { side: "A" } });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error.code).toBe("EMAIL_REQUIRED");
  // Giving the email (email + code) signs them in and voting goes on.
  await lock.getByLabel("Your email").fill(`gate6-${stamp}@test.dev`);
  await lock.getByRole("button", { name: "Email me a code" }).click();
  const code = (await lock.getByText(/Dev mode: your code is/).innerText()).match(/\d{6}/)![0];
  await lock.getByLabel("Code").fill(code);
  await lock.getByRole("button", { name: "Verify" }).click();
  await p.waitForLoadState("load");
  await p.waitForTimeout(1500);
  await expect(p.getByTestId("email-gate")).toHaveCount(0);
  await expect(p.getByTestId("post-gate")).toHaveCount(0);
  const again = await p.request.post(`/api/battles/${items[6].slug}/vote`, { data: { side: "B" } });
  expect(again.status()).toBe(200);
  await ctx.close();
});

test("gate timing × email lock: wall after 4, email optional (Keep voting stays)", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { postgate: true, gate6: "g4_opt" });
  const p = await ctx.newPage();
  await p.goto("/vote");
  const { out, items } = await gate6Votes(p, 5);
  expect(out.map((o) => o.status)).toEqual([200, 200, 200, 200, 403]);
  expect(out.map((o) => !!o.body.postGate)).toEqual([false, false, false, true, false]);
  await p.goto("/post/quick?next=/vote");
  await quickPost(p, `Is it OK to skip a friend's birthday dinner? ${stamp}`);
  const done = p.getByTestId("quick-post-done");
  await expect(done.getByTestId("post-notify").getByText("Get an email when the results are in?")).toBeVisible();
  await expect(done.getByTestId("quick-post-keep-voting")).toBeVisible();
  // No email needed: voting goes on.
  const next = await p.request.post(`/api/battles/${items[6].slug}/vote`, { data: { side: "A" } });
  expect(next.status()).toBe(200);
  await ctx.close();
});

test("gate timing × email lock: no question required never shows the wall", async ({ browser, baseURL }) => {
  // In the wall group otherwise ("postgate"), but the "No question required" test group overrides it.
  const ctx = await guestIn(browser, baseURL, "control", { postgate: true, gate6: "no_gate" });
  const p = await ctx.newPage();
  await p.goto("/vote");
  const { out } = await gate6Votes(p, 6);
  expect(out.map((o) => o.status)).toEqual([200, 200, 200, 200, 200, 200]);
  expect(out.some((o) => !!o.body.postGate)).toBe(false);
  await p.goto("/vote");
  await p.waitForTimeout(1500);
  await expect(p.getByTestId("post-gate")).toHaveCount(0);
  await ctx.close();
});

test("no question required recreates Nov 25: the closable half keeps voting past the free votes", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "soft", { postgate: true, gate6: "no_gate" });
  const p = await ctx.newPage();
  await p.goto("/vote");
  const limit = ECONOMY_DEFAULTS.guestVoteLimit;
  const { out } = await gate6Votes(p, limit + 1);
  expect(out.every((o) => o.status === 200)).toBe(true);
  // The closable sign-up dialog comes on the last free vote, as in the Nov 24 sign-up gate test's group B.
  expect((out[limit - 1].body as { gatePrompt?: boolean }).gatePrompt).toBe(true);
  await ctx.close();
});

test("no question required recreates Nov 25: the wall half must sign up after the free votes", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control", { postgate: true, gate6: "no_gate" });
  const p = await ctx.newPage();
  await p.goto("/vote");
  const limit = ECONOMY_DEFAULTS.guestVoteLimit;
  const { out } = await gate6Votes(p, limit + 1);
  expect(out.slice(0, limit).every((o) => o.status === 200)).toBe(true);
  expect(out[limit].body.error?.code).toBe("SIGNUP_REQUIRED");
  await ctx.close();
});

test("post a question to keep voting: the other half votes as usual", async ({ browser, baseURL }) => {
  const ctx = await guestIn(browser, baseURL, "control");
  const p = await ctx.newPage();
  await p.goto("/vote");
  const cast = await apiVotes(p, 5);
  expect(cast.every((c) => c.status === 200)).toBe(true);
  await p.goto("/vote");
  await p.waitForTimeout(1000);
  await expect(p.getByTestId("post-gate")).toHaveCount(0);
  await ctx.close();
});

test("all results page: every battle's split, linked from Discover; the voting card still hides it", async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto("/discover");
  await p.getByTestId("all-results-link").click();
  await p.waitForURL(/\/results/);
  const list = p.getByTestId("results-list");
  await expect(list.getByText(/\d+%/).first()).toBeVisible();
  await expect(list.getByText(/\d+ votes? · (Live|Closed)/).first()).toBeVisible();
  await snap(p, "all-results");
  await p.getByRole("link", { name: "Newest" }).click();
  await p.waitForURL(/sort=new/);
  await expect(list.locator("li").first()).toBeVisible();
  // Opening a live one shows the voting card without the split.
  const live = list.locator("li", { hasText: "Live" }).first();
  if (await live.count()) {
    await live.getByRole("link").click();
    await p.waitForURL(/\/b\//);
    await expect(p.getByText("Tap to vote")).toBeVisible();
  }
  await ctx.close();
});

/** The e2e admin (ADMIN_EMAILS has admin@test.dev in CI and locally); onboards on first use. */
async function adminPage(browser: Browser) {
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => localStorage.setItem("cp_tour_v1", "seen"));
  const page = await ctx.newPage();
  await page.goto("/signin");
  await page.getByLabel("Your email").fill("admin@test.dev");
  await page.getByRole("button", { name: "Email me a code" }).click();
  const hint = await page.getByText(/Dev mode: your code is \d{6}/).textContent();
  await page.getByLabel("Code").fill(hint!.match(/\d{6}/)![0]);
  await page.getByRole("button", { name: "Verify" }).click();
  // A new account gets the username step; a returning one lands back in the app.
  const pick = page.getByLabel(/Pick a username/);
  const isNew = await pick.waitFor({ timeout: 6000 }).then(() => true, () => false);
  if (isNew) await onboard(page, `admin_${stamp}`.slice(0, 20));
  else await page.waitForURL((u) => !u.pathname.startsWith("/signin"));
  return page;
}

test("low content moderation: admin pauses a new battle; out of the deck, its page says why, the poster is told", async ({ browser }) => {
  // A guest posts from the quick form (no email: told in their browser).
  const gctx = await browser.newContext();
  const g = await gctx.newPage();
  await g.goto("/");
  const title = `Which one should I get? ${stamp}`;
  const posted = await g.request.post("/api/post-gate", { data: { title, a: "This", b: "That", adult: true } });
  expect(posted.status()).toBe(200);
  const { slug } = (await posted.json()) as { slug: string };
  // A signed-in poster with an email (told by email).
  const poster = await newUser(browser, "lowposter");
  const title2 = `Red or blue? ${stamp}`;
  const made = await poster.request.post("/api/battles", { data: { title: title2, deadlineHours: 24, options: [{ label: "Red" }, { label: "Blue" }] } });
  expect(made.status()).toBe(200);
  const slug2 = ((await made.json()) as { slug: string }).slug;

  const admin = await adminPage(browser);
  await admin.goto("/admin/low-content");
  const list = admin.getByTestId("low-content-list");
  await expect(list.getByText(title)).toBeVisible();
  admin.on("dialog", (d) => d.accept());
  const row = list.locator("li", { hasText: title });
  await row.getByRole("button", { name: "Pause" }).click();
  await expect(admin.getByText("Paused. The poster will see it in their browser.")).toBeVisible();
  await expect(row.getByRole("button", { name: "Unpause" })).toBeVisible();
  await snap(admin, "low-content-admin");
  const row2 = list.locator("li", { hasText: title2 });
  await row2.getByRole("button", { name: "Pause" }).click();
  await expect(admin.getByText("Paused. The poster was emailed.")).toBeVisible();

  // Votes are refused and it's out of everyone's deck.
  const vctx = await browser.newContext();
  const viewer = await vctx.newPage();
  await viewer.goto(`/b/${slug}`);
  await expect(viewer.getByTestId("paused-banner").getByText("Paused due to not enough content")).toBeVisible();
  await expect(viewer.getByRole("button", { name: /^Vote for/ })).toHaveCount(0);
  const refused = await viewer.request.post(`/api/battles/${slug}/vote`, { data: { side: "A" } });
  expect(refused.status()).toBeGreaterThanOrEqual(400);
  const feed = (await viewer.request.get("/api/feed?limit=50").then((r) => r.json())).items as { slug: string }[];
  expect(feed.some((i) => i.slug === slug || i.slug === slug2)).toBe(false);

  // The guest sees the notice once, on their next visit.
  await g.goto("/vote");
  const notice = g.getByTestId("paused-notice");
  await expect(notice.getByText("Your battle was paused because there was not enough content for voters to make a decision.", { exact: false })).toBeVisible();
  await snap(g, "low-content-notice");
  await notice.getByRole("button", { name: "Close" }).click();
  await g.reload();
  await g.waitForTimeout(1000);
  await expect(g.getByTestId("paused-notice")).toHaveCount(0);

  // The emailed poster: no pop-up; the page offers a relaunch that opens the composer with the battle filled in.
  await poster.goto(`/b/${slug2}`);
  await expect(poster.getByTestId("paused-notice")).toHaveCount(0);
  await snap(poster, "low-content-owner");
  await poster.getByRole("button", { name: "Add details and relaunch" }).click();
  await poster.waitForURL(/\/post$/);
  await expect(poster.getByText("Red").first()).toBeVisible();

  // Unpause puts it back live.
  await row.getByRole("button", { name: "Unpause" }).click();
  await expect(admin.getByText("Back live.")).toBeVisible();
  await viewer.reload();
  await expect(viewer.getByTestId("paused-banner")).toHaveCount(0);
  for (const c of [gctx, vctx]) await c.close();
});

test("You page: Pickbot first with suggested questions, lime Ask button, Earn above the menu", async ({ browser }) => {
  // 10% of accounts are in the Pickbot holdout (stable per account): make a fresh one until it isn't.
  let p: Page | null = null;
  for (let i = 0; i < 4 && !p; i++) {
    const pg = await newUser(browser, `youorder${i}`);
    await pg.goto("/you");
    if (await pg.getByTestId("you-pickbot").waitFor({ timeout: 8000 }).then(() => true, () => false)) p = pg;
  }
  test.skip(!p, "every account landed in the holdout");
  const page = p!;
  const titles = await page.locator("h2").allTextContents();
  expect(titles[0]).toContain("Pickbot");
  expect(titles.indexOf("Your taste")).toBeLessThan(titles.indexOf("Your battles"));
  expect(titles.at(-1)).toContain("Earn");
  // Earn sits below the menu list, the last thing above the tab bar.
  const earnTop = await page.getByRole("heading", { name: "Earn ⚡" }).evaluate((e) => e.getBoundingClientRect().top);
  const menuTop = await page.getByRole("link", { name: "Settings" }).evaluate((e) => e.getBoundingClientRect().top);
  expect(earnTop).toBeGreaterThan(menuTop);
  // New questions to ask (fake AI under e2e), not their old ones; a tap fills Pickbot's box.
  const first = page.getByTestId("pickbot-suggestion").first();
  await expect(first).toBeVisible();
  const q = (await first.textContent())!.trim();
  await expect(page.getByTestId("pickbot-ask")).toHaveClass(/btn-cta/);
  await expect(page.getByTestId("pickbot-archive")).toHaveCount(0);
  await first.click();
  await page.waitForURL(/\/ask\?/);
  await expect(page.getByLabel("Ask Pickbot")).toHaveValue(q);
});

test("closing the loop goes straight on to the next ended battle, then back to You", async ({ browser }) => {
  const poster = await newUser(browser, "chainloop");
  const slugs: string[] = [];
  for (const t of ["Tacos or sushi", "Beach or mountains"]) {
    const made = await poster.request.post("/api/battles", { data: { title: `${t}? ${stamp}`, deadlineHours: 24, options: [{ label: "One" }, { label: "Two" }] } });
    expect(made.status()).toBe(200);
    const { slug } = (await made.json()) as { slug: string };
    expect((await poster.request.patch(`/api/battles/${slug}`, { data: { action: "close" } })).status()).toBe(200);
    slugs.push(slug);
  }
  const [older, newer] = slugs; // the newer-ended one comes next, like the Closed list in You

  await poster.goto(`/b/${older}/report`);
  await poster.getByRole("button", { name: "Picked One" }).click();
  await poster.getByRole("button", { name: /Share the outcome/ }).click();
  await expect(poster.getByText(/1 more to close/)).toBeVisible();
  await poster.waitForURL(new RegExp(`/b/${newer}/report$`));
  await expect(poster.getByRole("heading", { name: /Beach or mountains/ })).toBeVisible();
  await snap(poster, "loop-next");

  await poster.getByRole("button", { name: "Picked Two" }).click();
  await poster.getByRole("button", { name: /Share the outcome/ }).click();
  await poster.waitForURL(/\/you$/);
  await expect(poster.getByText(/Loop closed · picked One/)).toBeVisible();
  await expect(poster.getByText(/Loop closed · picked Two/)).toBeVisible();
});
