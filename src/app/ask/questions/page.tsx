import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/viewer";
import { listThreads, pickbotAccess } from "@/server/services/pickbot";
import { ChatHeader, PickbotScreen } from "@/components/pickbot/Chat";
import { PickbotHistory } from "@/components/pickbot/History";

export const metadata = { title: "Your questions · Pickbot" };
export const dynamic = "force-dynamic";

/** "Your questions" (PRD S9), one tap from the Pickbot chat's title bar. */
export default async function QuestionsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?callbackUrl=/ask/questions");
  const access = await pickbotAccess(user);
  if (!access.ok) redirect("/ask");
  const threads = await listThreads(user);
  return (
    <PickbotScreen className="-mt-2 space-y-4">
      <ChatHeader back="/ask" sticky />
      <h1 className="text-[28px] leading-none">Your questions</h1>
      {threads.length ? (
        <PickbotHistory rows={threads} title="" />
      ) : (
        <p className="text-[15px] text-ink/70">
          Nothing yet. <Link href="/ask" className="text-accent">Ask Pickbot your first question</Link>.
        </p>
      )}
      <Link href="/ask" className="btn-primary inline-flex">
        New question
      </Link>
    </PickbotScreen>
  );
}
