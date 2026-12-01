/**
 * SEO for battle pages (Shimon, Dec 1 2026). Pure rules, tested in tests/unit/seo.test.ts.
 *
 * - Readable links: /b/<slug>-<words-from-the-title>. The 8-char slug is base62 (no "-"), so everything after the
 *   first "-" is decoration; old bare /b/<slug> links keep working and point Google at the readable one (canonical).
 * - Verdict pages: a closed battle shows its split, reasons and outcome to everyone (open battles stay vote-first).
 * - Index only battles worth reading: public, closed, not a "People like you are asking" preset, and at least
 *   economy `seoIndexMinVotes` real (non-seed) votes. Everything else is noindex (links still followed).
 */

const MAX_WORDS_LEN = 70;

/** "Is it cheating if he still texts his ex?" → "is-it-cheating-if-he-still-texts-his-ex". */
export function seoWords(title: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (words.length <= MAX_WORDS_LEN) return words;
  const cut = words.slice(0, MAX_WORDS_LEN + 1);
  const at = cut.lastIndexOf("-");
  return (at > 20 ? cut.slice(0, at) : words.slice(0, MAX_WORDS_LEN)).replace(/-+$/g, "");
}

/** Public path of a battle page with its readable words. */
export function battlePath(slug: string, title: string): string {
  const w = seoWords(title);
  return w ? `/b/${slug}-${w}` : `/b/${slug}`;
}

/** The battle slug inside a /b/[slug] route param ("ijFLNZnv-should-i…" or plain "ijFLNZnv"). */
export function slugFromParam(param: string): string {
  let p = param;
  try {
    p = decodeURIComponent(param);
  } catch {
    /* keep the raw value */
  }
  return p.split("-")[0];
}

/** Results (split, reasons, outcome) are public to everyone once a battle has closed. */
export function resultsPublic(b: { status: string }): boolean {
  return b.status === "CLOSED";
}

export type IndexInput = {
  visibility: string;
  status: string;
  askingPreset: boolean;
  /** Votes that aren't seed votes (`vote.source <> 'seed'`). */
  realVotes: number;
};

/** Should search engines index this battle page? */
export function isIndexable(b: IndexInput, minRealVotes: number): boolean {
  return b.visibility === "PUBLIC" && resultsPublic(b) && !b.askingPreset && b.realVotes >= Math.max(1, minRealVotes);
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** "1,240 votes: 68% said Not fair" (or "split 50/50"). */
export function verdictLine(r: { a: number; b: number; total: number }, A: string, B: string): string {
  const head = `${count(r.total)} vote${r.total === 1 ? "" : "s"}`;
  if (r.a === r.b) return `${head}: split 50/50`;
  return r.a > r.b ? `${head}: ${r.a}% said ${A}` : `${head}: ${r.b}% said ${B}`;
}

/** Page title for search results. Open battles keep the plain question. */
export function seoTitle(title: string, verdict: { r: { a: number; b: number; total: number }; A: string; B: string } | null): string {
  if (!verdict || verdict.r.total === 0) return title;
  return `${title} (${verdictLine(verdict.r, verdict.A, verdict.B)})`;
}

/** Meta description, ≤ 160 characters. */
export function seoDescription(
  o: { A: string; B: string; context: string | null; r: { a: number; b: number; total: number } | null },
): string {
  let s: string;
  if (o.r && o.r.total > 0) {
    s = `${count(o.r.total)} people voted: ${o.r.a}% ${o.A}, ${o.r.b}% ${o.B}. ${o.context ?? "See why they picked it."}`;
  } else {
    s = `${o.A} or ${o.B}? ${o.context ?? "Tap to vote — it takes one second."}`;
  }
  s = s.replace(/\s+/g, " ").trim();
  return s.length <= 160 ? s : `${s.slice(0, 157).replace(/\s+\S*$/, "")}…`;
}

export type JsonLdInput = {
  url: string;
  title: string;
  context: string | null;
  createdAt: string;
  author: { name: string | null; handle: string | null; anon: boolean };
  A: string;
  B: string;
  results: { a: number; b: number; total: number };
  outcome: { chosen: string; note: string | null; reportedAt: string } | null;
  reasons: { text: string; by: string; side: "A" | "B"; at: string; helpful: number }[];
  images: string[];
  siteUrl: string;
};

/**
 * schema.org DiscussionForumPosting for Google's "Discussions and forums" results: the question is the post, the
 * typed reasons are the comments. Only built for pages that show those reasons to everyone (closed battles).
 */
export function battleJsonLd(o: JsonLdInput): Record<string, unknown> {
  const name = o.author.anon ? "Anonymous" : o.author.name || (o.author.handle ? `@${o.author.handle}` : "A crowdpick.ai member");
  const author: Record<string, unknown> = { "@type": "Person", name };
  if (!o.author.anon && o.author.handle) author.url = `${o.siteUrl}/u/${o.author.handle}`;
  const label = (s: string) => (s === "A" ? o.A : s === "B" ? o.B : null);
  const lines = [o.context, `${o.A} or ${o.B}? The crowd's verdict: ${o.results.a}% ${o.A}, ${o.results.b}% ${o.B} (${verdictLine(o.results, o.A, o.B)}).`];
  if (o.outcome) {
    const chose = label(o.outcome.chosen);
    lines.push(`What happened: ${chose ? `went with ${chose}` : "went with neither"}.${o.outcome.note ? ` ${o.outcome.note}` : ""}`);
  }
  const comments = [...o.reasons]
    .sort((x, y) => y.helpful - x.helpful)
    .slice(0, 20)
    .map((r) => ({
      "@type": "Comment",
      text: `${label(r.side)}: ${r.text}`,
      datePublished: r.at,
      author: { "@type": "Person", name: r.by },
      ...(r.helpful > 0
        ? { interactionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: r.helpful } }
        : {}),
    }));
  return {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    mainEntityOfPage: o.url,
    url: o.url,
    headline: o.title.slice(0, 110),
    text: lines.filter(Boolean).join("\n\n"),
    datePublished: o.createdAt,
    ...(o.outcome ? { dateModified: o.outcome.reportedAt } : {}),
    author,
    ...(o.images.length ? { image: o.images } : {}),
    interactionStatistic: [
      { "@type": "InteractionCounter", interactionType: "https://schema.org/VoteAction", userInteractionCount: o.results.total },
      { "@type": "InteractionCounter", interactionType: "https://schema.org/CommentAction", userInteractionCount: o.reasons.length },
    ],
    ...(comments.length ? { comment: comments } : {}),
  };
}

/** Serialise JSON-LD for a <script> tag (no "</script>" breakouts). */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
