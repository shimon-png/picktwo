import { getViewer } from "@/server/viewer";
import { QuickPostForm } from "@/components/compose/QuickPostForm";

export const metadata = { title: "Post a question" };
export const dynamic = "force-dynamic";

/** The simple "post a question" form behind the post-to-keep-voting wall (services/post-gate.ts). */
export default async function QuickPostPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ user }, sp] = await Promise.all([getViewer(), searchParams]);
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/vote";
  return <QuickPostForm signedIn={!!user} next={next} emailed={!!user?.email && user.notifyEmail} />;
}
