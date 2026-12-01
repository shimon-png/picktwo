import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getViewer } from "@/server/viewer";
import { getBattleView, getBattleRow } from "@/server/services/battles";
import { AppError } from "@/server/errors";
import { BattleClient } from "@/components/battle/BattleClient";
import { DiscoverVote } from "@/components/battle/DiscoverVote";
import { appUrl, pct } from "@/lib/utils";
import { battleJsonLd, battlePath, jsonLdString, resultsPublic, seoDescription, seoTitle, slugFromParam, verdictLine } from "@/lib/seo";
import { battleIndexable } from "@/server/services/seo";
import { db } from "@/server/db";
import { options } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { track } from "@/server/analytics";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = slugFromParam((await params).slug);
  const b = await getBattleRow(slug);
  if (!b || b.status === "HIDDEN") return { title: "Battle not found", robots: { index: false } };
  if (b.visibility === "FRIENDS") return { title: "A friends-only battle", robots: { index: false } };
  const opts = await db.select().from(options).where(eq(options.battleId, b.id));
  const A = opts.find((o) => o.side === "A")?.label ?? "";
  const B = opts.find((o) => o.side === "B")?.label ?? "";
  // Closed battles are public verdict pages: the split goes in the title and description (lib/seo.ts).
  const r = resultsPublic(b) ? pct(b.votesA, b.votesB) : null;
  const description = seoDescription({ A, B, context: b.context, r });
  const url = appUrl(battlePath(b.slug, b.title));
  const indexable = await battleIndexable(b);
  const shareTitle = r && r.total > 0 ? `${b.title} · ${verdictLine(r, A, B)}` : `Help me choose: ${b.title}`;
  return {
    title: seoTitle(b.title, r ? { r, A, B } : null),
    description,
    alternates: { canonical: url },
    openGraph: { title: shareTitle, description, url, type: "website" },
    twitter: { card: "summary_large_image", title: shareTitle, description },
    robots:
      b.visibility === "LINK_ONLY"
        ? { index: false, follow: false }
        : indexable
          ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } }
          : { index: false, follow: true },
  };
}

export default async function BattlePage({ params, searchParams }: Props) {
  const slug = slugFromParam((await params).slug);
  const { src } = await searchParams;
  const viewer = await getViewer();
  let view;
  try {
    view = await getBattleView(slug, viewer);
  } catch (e) {
    if (e instanceof AppError && (e.code === "UNAUTHORIZED" || e.code === "FORBIDDEN"))
      return (
        <div className="card mx-auto mt-10 max-w-md space-y-4 p-6 text-center">
          <h1 className=" text-xl font-medium">🔒 Friends only</h1>
          <p className="text-zinc-600">{e.message}</p>
          {!viewer.user && (
            <Link className="btn-cta" href={`/signin?callbackUrl=/b/${slug}`}>
              Sign in
            </Link>
          )}
        </div>
      );
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  if (!view) notFound();
  track("battle_viewed", { battleId: view.id, source: src ?? "link" }, { userId: viewer.user?.id, deviceId: viewer.deviceId });
  const source = src === "feed" || src === "home" || src === "profile" || src === "discover" || src === "search" ? src : "link";
  // From Discover, not voted yet: a vote-only view (no scores or reasons until you vote), then back to Discover.
  if ((source === "discover" || source === "search") && !view.isOwner && !view.myVote) return <DiscoverVote initial={view} source={source} />;
  const url = appUrl(battlePath(view.slug, view.title));
  // Structured data (Google "Discussions and forums") only where the verdict and reasons show to everyone.
  const ld =
    view.visibility === "PUBLIC" && resultsPublic(view) && view.results && view.results.total > 0
      ? battleJsonLd({
          url,
          siteUrl: appUrl(),
          title: view.title,
          context: view.context,
          createdAt: view.createdAt,
          author: { name: view.author.name, handle: view.author.handle, anon: view.anon },
          A: view.options.A.label,
          B: view.options.B.label,
          results: view.results,
          outcome: view.outcome,
          reasons: [...view.reasons.A, ...view.reasons.B].filter((r) => !r.mine),
          images: [view.options.A, view.options.B].map((o) => o.imageUrl).filter((u): u is string => !!u && u.startsWith("https://")),
        })
      : null;
  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />}
      <BattleClient initial={view} signedIn={!!viewer.user} shareUrl={url} source={source} />
    </>
  );
}
