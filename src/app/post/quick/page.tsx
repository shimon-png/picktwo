import { getViewer } from "@/server/viewer";
import { QuickPostForm } from "@/components/compose/QuickPostForm";
import { gateEmailArmSafe } from "@/server/services/gate-email";
import { armEmailRequired } from "@/server/services/gate-email-rules";

export const metadata = { title: "Post a question" };
export const dynamic = "force-dynamic";

/** The simple "post a question" form behind the post-to-keep-voting wall (services/post-gate.ts). */
export default async function QuickPostPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const { user } = viewer;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/vote";
  // Gate timing × email lock test: guests in an "email required" group must give an email after posting.
  const arm = user ? null : await gateEmailArmSafe(viewer);
  return <QuickPostForm signedIn={!!user} next={next} emailed={!!user?.email && user.notifyEmail} emailRequired={!!arm && armEmailRequired(arm)} />;
}
