import Link from "next/link";
import { redirect } from "next/navigation";
import { History, Sparkles } from "lucide-react";
import { getCurrentUser, isAdmin } from "@/server/viewer";
import { onboardingUrl, profileIncomplete } from "@/lib/profile";
import { getEconomy } from "@/server/services/config";
import { answersLeftFor, isPlus, listThreads, pickbotAccess } from "@/server/services/pickbot";
import { profileProgressFor } from "@/server/services/profile-progress";
import { ProfileBar } from "@/components/taste/ProfileBar";
import { AskComposer } from "@/components/pickbot/AskComposer";
import { BotBubble, ChatHeader, PickbotScreen } from "@/components/pickbot/Chat";
import { presetById } from "@/lib/asking";

export const metadata = { title: "Ask Pickbot" };
export const dynamic = "force-dynamic";

/** Ask (Pickbot PRD S1): a chat window with Pickbot; past questions live at /ask/questions. */
export default async function AskPage({ searchParams }: { searchParams: Promise<{ preset?: string; q?: string; mine?: string }> }) {
  // "People like you are asking" (lib/asking.ts): the tapped question comes filled in, through sign-up and onboarding.
  const sp = await searchParams;
  const preset = presetById(sp.preset);
  // An AI-written question from the deck card comes as plain text.
  const typed = !preset && typeof sp.q === "string" ? sp.q.trim().slice(0, 200) : "";
  const here = preset ? `/ask?preset=${preset.id}` : typed ? `/ask?q=${encodeURIComponent(typed)}` : "/ask";
  const user = await getCurrentUser();
  if (user && profileIncomplete(user)) redirect(onboardingUrl(here));
  const access = await pickbotAccess(user);
  if (!access.ok) {
    const signin = access.reason === "signin";
    return (
      <PickbotScreen className="-mt-2 space-y-4">
        <ChatHeader back="/vote" status="Your AI decision helper" />
        <Intro />
        <div className="card space-y-3 px-5 py-5">
          {signin ? (
            <>
              <p className="text-[15px] text-ink/80">Sign up to ask Pickbot. It learns your taste from the battles you vote on, so your answers fit you.</p>
              <Link href={`/signin?callbackUrl=${encodeURIComponent(here)}`} className="btn-primary inline-flex">
                Sign up to ask
              </Link>
            </>
          ) : (
            <p className="text-[15px] text-ink/80">
              Pickbot is coming soon. Keep voting: every battle you answer makes your future answers fit you better.
              {access.reason === "unconfigured" && isAdmin(user) && <span className="mt-2 block text-[13px] text-b">Admin: add ANTHROPIC_API_KEY in Vercel to turn it on.</span>}
            </p>
          )}
        </div>
      </PickbotScreen>
    );
  }
  const [progress, left, threads, e] = await Promise.all([profileProgressFor({ user, deviceId: null }), answersLeftFor(user!), listThreads(user), getEconomy()]);
  const first = user!.name?.trim().split(/\s+/)[0];
  const status = left != null && !isPlus(user) ? `Online · ${left} of ${e.pickbotFreePerDay} free answers left today` : "Online";
  return (
    // A chat window (Alex, Nov 29): title bar, Pickbot's greeting in bubbles, examples + message bar docked at the bottom.
    <PickbotScreen className="-mb-28 -mt-2 flex min-h-dvh flex-col gap-4 pb-[calc(3.625rem+env(safe-area-inset-bottom))] md:-mb-12 md:pb-0">
      <h1 className="sr-only">Ask Pickbot</h1>
      <ChatHeader
        back="/vote"
        sticky
        status={status}
        right={
          <Link href="/ask/questions" className="flex shrink-0 items-center gap-1.5 rounded-full bg-violet-soft px-3 py-1.5 text-[13px] font-semibold text-violet">
            <History className="size-4" aria-hidden />
            Your questions
            {threads.length > 0 && <span className="tabular-nums opacity-70">{threads.length}</span>}
          </Link>
        }
      />
      {progress && !progress.complete && <ProfileBar p={progress} place="ask" />}
      <div className="space-y-2">
        <BotBubble>
          Hi{first ? ` ${first}` : ""}! 👋 I’m Pickbot. Stuck on a choice? Ask me in your own words, and add photos if it helps.
        </BotBubble>
        <BotBubble avatar={false}>
          I answer <b>for you</b>, from your taste, and the crowd votes on it too.
        </BotBubble>
        {left === 0 && <BotBubble avatar={false}>You’ve used today’s free answers. Come back tomorrow for more.</BotBubble>}
      </div>
      <div className="flex-1" />
      {preset ? (
        <AskComposer initialText={preset.q} preset={preset.id} dock="tabs" />
      ) : typed ? (
        <AskComposer initialText={typed} dock="tabs" />
      ) : (
        <AskComposer examples focus={sp.mine === "1"} dock="tabs" placeholder="Message Pickbot…" />
      )}
    </PickbotScreen>
  );
}

function Intro() {
  return (
    <div className="space-y-2">
      <h1 className="flex items-center gap-2 text-[34px] leading-none">
        <Sparkles className="size-7 text-violet" aria-hidden /> Ask Pickbot
      </h1>
      <p className="text-[15px] text-ink/75">
        Stuck on a choice? Ask in your own words. Add photos if it helps. I’ll answer <i>for you</i>, and the crowd can weigh in.
      </p>
    </div>
  );
}
