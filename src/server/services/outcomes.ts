import { and, eq, isNotNull } from "drizzle-orm";
import { ANON_NAME, isAnon } from "@/lib/anon";
import { db } from "../db";
import { battles, outcomes, votes, users, type User } from "../db/schema";
import { AppError } from "../errors";
import { assertCleanText } from "../moderation";
import { awardPoints } from "./points";
import { getEconomy } from "./config";
import { notify } from "./notifications";
import { applyOutcomeToReputation } from "./reputation";
import { getBattleRow, getOwnedBattle } from "./battles";
import { PICKBOT_NAME } from "@/lib/pickbot";
import { track } from "../analytics";

export async function reportOutcome(
  slug: string,
  user: User,
  input: { chosen: "A" | "B" | "NEITHER"; thumb?: "UP" | "DOWN" | null; note?: string; photoUrl?: string },
  /** Pickbot crowd battle: the caller checked `user` asked it (pickbot_thread). Voters only ever see "Asked via Pickbot". */
  opts: { pickbotAsker?: boolean } = {},
) {
  const b = opts.pickbotAsker ? await getBattleRow(slug) : await getOwnedBattle(slug, user);
  if (!b) throw new AppError("NOT_FOUND", "Battle not found");
  const economy = await getEconomy();
  const total = b.votesA + b.votesB;
  const now = new Date();
  const isOpen = b.status === "OPEN";
  if (isOpen && total < economy.minVotesForLoop)
    throw new AppError("CONFLICT", `Wait for at least ${economy.minVotesForLoop} votes or the deadline before reporting back`);
  assertCleanText(input.note);
  const thumb = input.chosen === "NEITHER" ? null : (input.thumb ?? null);
  // No "How did it go?" step any more (Alex, Dec 4): the winner the poster picked is the right answer
  // unless an older client sent 👎. Stored thumb stays null so nobody is shown "went well" they didn't say.
  const scoreThumb = input.chosen === "NEITHER" ? null : (thumb ?? "UP");

  const [existing] = await db.select().from(outcomes).where(eq(outcomes.battleId, b.id));
  if (existing) {
    if (now.getTime() - existing.reportedAt.getTime() > 7 * 86400_000)
      throw new AppError("CONFLICT", "Outcomes can only be edited for 7 days");
    await db
      .update(outcomes)
      .set({ chosen: input.chosen, thumb, note: input.note || null, photoUrl: input.photoUrl || existing.photoUrl, editedAt: now })
      .where(eq(outcomes.id, existing.id));
    return { points: 0, edited: true };
  }

  const result = await db.transaction(async (tx) => {
    await tx.insert(outcomes).values({
      battleId: b.id,
      userId: user.id,
      chosen: input.chosen,
      thumb,
      note: input.note || null,
      photoUrl: input.photoUrl || null,
    });
    if (isOpen) await tx.update(battles).set({ status: "CLOSED", closedAt: now, deadline: now, updatedAt: now }).where(eq(battles.id, b.id));

    let points = 0;
    if (total >= economy.minVotesForLoop) {
      points += await awardPoints(tx, user.id, economy.loopClosedPoints, "LOOP_CLOSED", { battleId: b.id, idemKey: `loop:${b.id}` });
      const deadline = isOpen ? now : b.deadline;
      if (now.getTime() - deadline.getTime() <= economy.loopClosedFastHours * 3600_000)
        points += await awardPoints(tx, user.id, economy.loopClosedFastBonus, "LOOP_CLOSED_FAST", { battleId: b.id, idemKey: `loopfast:${b.id}` });
      if ((input.note?.trim().length ?? 0) >= economy.outcomeNoteMinChars)
        points += await awardPoints(tx, user.id, economy.outcomeNotePoints, "OUTCOME_NOTE", { battleId: b.id, idemKey: `note:${b.id}` });
    }

    // Notify voters and award "Called it" (PRD 5.3)
    const voters = await tx
      .select({ id: votes.id, userId: votes.userId, side: votes.side })
      .from(votes)
      .where(and(eq(votes.battleId, b.id), isNotNull(votes.userId)));
    for (const v of voters) {
      let called = 0;
      if (scoreThumb === "UP" && v.side === input.chosen)
        called = await awardPoints(tx, v.userId!, economy.calledItPoints, "CALLED_IT", { battleId: b.id, voteId: v.id, idemKey: `called:${v.id}` });
      await notify(tx, v.userId!, called ? "CALLED_IT" : "OUTCOME", {
        slug: b.slug,
        title: b.title,
        chosen: input.chosen,
        thumb,
        yourSide: v.side,
        points: called,
        poster: opts.pickbotAsker ? PICKBOT_NAME : isAnon(b.tags) ? ANON_NAME : user.name || user.handle,
      });
    }
    await applyOutcomeToReputation(tx, b, input.chosen, scoreThumb);
    await tx.update(users).set({ lastActiveAt: now }).where(eq(users.id, user.id));
    return { points };
  });

  track(
    "outcome_reported",
    {
      battleId: b.id,
      chosen: input.chosen,
      thumb,
      hoursAfterDeadline: (now.getTime() - b.deadline.getTime()) / 3600_000,
      withNote: !!input.note,
      crowdSide: b.votesA === b.votesB ? "tie" : b.votesA > b.votesB ? "A" : "B",
      votesA: b.votesA,
      votesB: b.votesB,
    },
    { userId: user.id },
  );
  return { ...result, edited: false };
}
