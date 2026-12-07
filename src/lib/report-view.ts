/** Pure helpers for the admin Moderation queue (Alex, Dec 6 2026: every report must show what was reported). */

export type AccountKind = "seed" | "guest" | "no_email" | "real";

/** What kind of account a reported profile is, so admins know a seed poster from a real person. */
export function accountKind(id: string, hasEmail: boolean | null, guest: boolean | null): AccountKind {
  if (id.startsWith("seed_")) return "seed";
  if (guest) return "guest";
  if (!hasEmail) return "no_email";
  return "real";
}

export const ACCOUNT_LABELS: Record<AccountKind, string> = {
  seed: "Our seed account (auto-made poster, not a real person)",
  guest: "Guest's hidden account (posted from the post-a-question wall)",
  no_email: "No email (admin post-as or demo account)",
  real: "Real person (signed up with email)",
};

/** Which admin buttons make sense for a report target. Profiles can only be banned or dismissed. */
export function actionsFor(targetType: "BATTLE" | "REASON" | "USER"): { action: "approve" | "hide" | "delete" | "ban" | "dismiss"; label: string }[] {
  if (targetType === "USER")
    return [
      { action: "dismiss", label: "Dismiss (nothing wrong)" },
      { action: "ban", label: "Ban user" },
    ];
  if (targetType === "REASON")
    return [
      { action: "approve", label: "Keep it up" },
      { action: "hide", label: "Hide comment" },
      { action: "ban", label: "Ban commenter" },
      { action: "dismiss", label: "Dismiss" },
    ];
  return [
    { action: "approve", label: "Approve (show)" },
    { action: "hide", label: "Keep hidden" },
    { action: "delete", label: "Delete" },
    { action: "ban", label: "Ban author" },
    { action: "dismiss", label: "Dismiss" },
  ];
}
