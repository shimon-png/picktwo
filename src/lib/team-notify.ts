/**
 * Team inbox notices (Shimon, Dec 1 2026): an email to info@crowdpick.ai for every new sign-up and every new battle.
 * Pure: builds the subject + text + html; services/team-notify.ts gathers the facts and sends. Tested.
 * No email addresses, no Pickbot question text; anonymous battles stay "Anonymous" (like the admin pages).
 */
export const DEFAULT_TEAM_EMAIL = "info@crowdpick.ai";

/** Where the notices go: TEAM_NOTIFY_EMAIL overrides, "" turns them off. */
export function teamEmail(env: string | undefined): string | null {
  if (env === undefined) return DEFAULT_TEAM_EMAIL;
  return env.trim() || null;
}

export type SignupFacts = {
  handle: string | null;
  at: string;
  source: string;
  votesBefore: number;
  sex: string | null;
  ageRange: string | null;
  journeyUrl: string;
};

export type BattleFacts = {
  title: string;
  context: string | null;
  a: string;
  b: string;
  photos: number;
  poster: string;
  anon: boolean;
  how: "composer" | "quick form" | "Pickbot crowd question" | "admin post as";
  inReview: boolean;
  at: string;
  battleUrl: string;
  moderateUrl: string;
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
type Built = { subject: string; text: string; html: string };

function build(subject: string, rows: [string, string][], links: [string, string][]): Built {
  const text = [...rows.map(([k, v]) => `${k}: ${v}`), "", ...links.map(([k, u]) => `${k}: ${u}`)].join("\n");
  const html =
    `<table style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;border-collapse:collapse">` +
    rows.map(([k, v]) => `<tr><td style="color:#666;padding:2px 12px 2px 0;vertical-align:top">${esc(k)}</td><td>${esc(v)}</td></tr>`).join("") +
    `</table><p style="font:14px -apple-system,Segoe UI,sans-serif">${links.map(([k, u]) => `<a href="${esc(u)}">${esc(k)}</a>`).join(" · ")}</p>`;
  return { subject, text, html };
}

export function signupEmail(f: SignupFacts): Built {
  const who = f.handle ? `@${f.handle}` : "someone";
  return build(
    `[crowdpick] New sign-up: ${who}`,
    [
      ["Who", who],
      ["When", f.at],
      ["Came from", f.source],
      ["Votes before signing up", String(f.votesBefore)],
      ["About", [f.sex, f.ageRange].filter(Boolean).join(" · ") || "not given"],
    ],
    [["Their journey", f.journeyUrl]],
  );
}

export function battleEmail(f: BattleFacts): Built {
  const title = f.title.length > 80 ? `${f.title.slice(0, 79)}…` : f.title;
  return build(
    `[crowdpick] New battle${f.inReview ? " (held for review)" : ""}: ${title}`,
    [
      ["Question", f.title],
      ...(f.context ? ([["Story", f.context]] as [string, string][]) : []),
      ["A", f.a],
      ["B", f.b],
      ["Photos", String(f.photos)],
      ["Posted by", f.anon ? `${f.poster} (posted anonymously)` : f.poster],
      ["How", f.how],
      ["When", f.at],
      ...(f.inReview ? ([["Status", "Hidden until a moderator checks the photos"]] as [string, string][]) : []),
    ],
    [
      ["Open the battle", f.battleUrl],
      ["Low content moderation (pause)", f.moderateUrl],
    ],
  );
}
