"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { api, setPP, toast } from "@/lib/client";
import { cn } from "@/lib/utils";
import { AGE_RANGES, DEADLINE_PRESETS, KID_AGES, TITLE_MAX } from "@/lib/constants";
import { OptionEditor, type OptionDraft } from "./OptionEditor";
import { cleanTarget, type BattleTarget } from "@/server/services/targeting";
import { useZipTargets } from "@/lib/use-zip";
import { TOPICS, isTopic, topicLabel, topicOf, type TopicId } from "@/lib/topics";
import { suggestAnon } from "@/lib/anon";

type Visibility = "PUBLIC" | "LINK_ONLY" | "FRIENDS";
const DRAFT_KEY = "pt:draft";

const AUDIENCE: { id: Visibility; label: string; desc: string }[] = [
  { id: "PUBLIC", label: "Everyone", desc: "Shared by link and shown to relevant voters." },
  { id: "LINK_ONLY", label: "Link only", desc: "Only people you send the link to." },
  { id: "FRIENDS", label: "Friends", desc: "Mutual follows, signed in." },
];

export function ComposeForm({
  openLoops,
  isAdmin = false,
}: {
  openLoops: number;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [a, setA] = useState<OptionDraft>({ label: "" });
  const [b, setB] = useState<OptionDraft>({ label: "" });
  const [review, setReview] = useState(false);
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [context, setContext] = useState("");
  const [postAs, setPostAs] = useState("");
  const [target, setTarget] = useState<BattleTarget>({});
  // The poster's own topic for the Vote deck topics (lib/topics.ts); optional, else we work it out from the words.
  const [topic, setTopic] = useState<TopicId | null>(null);
  const [zipText, setZipText] = useState("");
  const [deadline, setDeadline] = useState<number>(24);
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");
  // "Post anonymously" (lib/anon.ts): ticked for them on touchy questions until they choose themselves.
  const [anonChoice, setAnonChoice] = useState<boolean | null>(null);
  // Review sheet: the smart-defaults summary, or "Change settings" (one step open at a time).
  const [settings, setSettings] = useState(false);
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Draft autosave (PRD B-12). Photos are uploaded to Blob the moment they're picked, so the draft
  // keeps their URLs (not the files): leaving the page and coming back restores everything.
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d) {
        // Old drafts stored just the option names as strings.
        setA(typeof d.a === "string" ? { label: d.a } : (d.a ?? { label: "" }));
        setB(typeof d.b === "string" ? { label: d.b } : (d.b ?? { label: "" }));
        setContext(d.context ?? "");
        if (d.titleEdited) {
          setTitle(d.title ?? "");
          setTitleEdited(true);
        }
        if (d.target) setTarget(d.target);
        if (isTopic(d.topic)) setTopic(d.topic);
        if (d.zipText) setZipText(d.zipText);
        // Drafts saved before the 5-day max could hold 168 (7 days): fall back to the longest preset still offered.
        if (d.deadline) setDeadline(DEADLINE_PRESETS.some((p) => p.hours === d.deadline) ? d.deadline : DEADLINE_PRESETS[DEADLINE_PRESETS.length - 1].hours);
        if (d.visibility) setVisibility(d.visibility);
        if (typeof d.anon === "boolean") setAnonChoice(d.anon);
      }
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ a, b, context, title, titleEdited, target, topic, zipText, deadline, visibility, anon: anonChoice }));
    } catch {}
  }, [loaded, a, b, context, title, titleEdited, target, topic, zipText, deadline, visibility, anonChoice]);

  const zips = zipText
    .split(/[,\s]+/)
    .map((z) => z.trim())
    .filter(Boolean);
  const cleanedTarget = cleanTarget({ ...target, zips });
  const zipTargets = useZipTargets(zips);
  const targetCount = cleanedTarget ? Object.keys(cleanedTarget).filter((k) => k !== "kidAges").length : 0;

  const ready = a.label.trim().length > 0 && b.label.trim().length > 0;
  const suggestedTitle = `${a.label.trim()} or ${b.label.trim()}?`.slice(0, 100);
  const question = titleEdited ? title : suggestedTitle;
  const anon = anonChoice ?? suggestAnon({ title: question, context, labels: [a.label, b.label], topic });
  // Friends-only would tell your friends it's yours, so anonymous posts go to everyone (or link only).
  const audience = anon ? AUDIENCE.filter((o) => o.id !== "FRIENDS") : AUDIENCE;
  const shownVisibility: Visibility = anon && visibility === "FRIENDS" ? "PUBLIC" : visibility;
  // What the summary shows: the topic they picked, else the one the deck would file it under.
  const shownTopic: TopicId = topic ?? topicOf({ title: question, context, labelA: a.label, labelB: b.label });
  const postingAs = isAdmin && postAs.trim() ? postAs.trim() : null;
  const deadlineLabel = DEADLINE_PRESETS.find((d) => d.hours === deadline)?.label ?? `${deadline} hours`;
  const audienceLabel = AUDIENCE.find((o) => o.id === shownVisibility)!.label;
  const whoSummary = targetCount ? `${audienceLabel} · ${targetCount} filter${targetCount > 1 ? "s" : ""}` : audienceLabel;
  function openSettings(sec: string | null) {
    setSettings(true);
    setOpenSec(sec);
  }

  function openReview() {
    if (!ready) return;
    setSettings(false);
    setReview(true);
  }

  async function publish() {
    if (question.trim().length < 3) return toast("Add a question (3+ characters)", "error");
    setBusy(true);
    try {
      const r = await api<{ slug: string; bonus: number }>("/api/battles", {
        body: {
          title: question.trim(),
          context: context.trim(),
          ...(isAdmin && postAs.trim() ? { postAs: postAs.trim() } : {}),
          tags: { ...(cleanedTarget ? { target: cleanedTarget } : {}), ...(topic ? { topic } : {}) },
          visibility: shownVisibility,
          deadlineHours: deadline,
          ...(anon && !(isAdmin && postAs.trim()) ? { anonymous: true } : {}),
          options: [clean(a), clean(b)],
        },
      });
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {}
      if (r.bonus) {
        toast(`+${r.bonus} for your first battle`, "pp");
        const me = await api<{ ppBalance: number }>("/api/me/priority").catch(() => null);
        setPP(me?.ppBalance);
      }
      router.push(`/b/${r.slug}/published`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(false);
    }
  }

  // Fills the screen, but grows and scrolls on short screens instead of squeezing the options on top of each other.
  return (
    <div className="-mx-4 -mt-2 flex min-h-dvh flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:min-h-[calc(100dvh-1rem)]">
      <div className="flex h-12 shrink-0 items-center">
        <Link href="/vote" className="-ml-2 rounded-lg p-2 text-ink hover:bg-surface" aria-label="Close">
          <X className="size-5" />
        </Link>
      </div>
      <h1 className="display text-[26px] leading-tight">What happened?</h1>

      {/* Story first, then the two choices (Alex, Nov 29): "what happened" is the natural way in, and battles
          with no context ("Eric or Anne?") get skipped. */}
      <div className="mt-3 shrink-0">
        <label className="flex items-baseline justify-between text-[15px] text-ink" htmlFor="context">
          <span>
            The story <span className="text-xs text-zinc-500">· people pick better with it</span>
          </span>
          {context.length > 200 && <span className="text-xs text-zinc-500">{280 - context.length}</span>}
        </label>
        <textarea
          id="context"
          className="input mt-1.5 resize-none"
          rows={3}
          maxLength={280}
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder="What’s going on? Who it’s for, the budget, what you’re torn about…"
        />
      </div>

      <p className="mt-4 shrink-0 text-[15px] text-ink">What are you deciding between?</p>
      <div className="mt-1.5 flex flex-1 flex-col gap-3">
        {/* Keyed on `loaded` so each editor re-derives its mode (photo / link / name) from the restored draft. */}
        <OptionEditor key={`a${loaded}`} side="A" value={a} onChange={setA} />
        <OptionEditor key={`b${loaded}`} side="B" value={b} onChange={setB} />
      </div>
      <p className="mt-1.5 text-xs text-zinc-500">No photos where a child’s face is visible.</p>

      <button className="btn-cta mt-3 w-full shrink-0 py-3" disabled={!ready} onClick={openReview}>
        Continue <ArrowRight className="size-4" aria-hidden />
      </button>

      {review && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="review-title">
          <button className="absolute inset-0 bg-ink/35" aria-label="Back to options" onClick={() => setReview(false)} />
          <div className="animate-sheet relative flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-t-[20px] bg-white shadow-lift">
            <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-300" aria-hidden />
            <div className="flex items-baseline justify-between px-4 pb-2 pt-3">
              <h2 id="review-title" className="text-lg">
                Ready to post
              </h2>
              {settings && (
                <button type="button" className="text-sm font-semibold text-accent" onClick={() => setSettings(false)}>
                  Done
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              {!settings ? (
                // "Smart defaults" (Alex's pick, Nov 29): a preview + one row of what we set up; most people just publish.
                <div className="space-y-4">
                  <button type="button" className="ready-preview w-full text-left" onClick={() => openSettings("question")} aria-label="Edit the question">
                    <span className="ready-title">{question.trim() || "Add a question"}</span>
                    <span className="mt-3 grid grid-cols-2 gap-2">
                      {[a, b].map((o, i) => (
                        <span key={i} className={cn("ready-opt", i === 0 ? "ready-opt-a" : "ready-opt-b")}>
                          {o.imageUrl || o.urlImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={o.imageUrl || o.urlImage} alt="" className="absolute inset-0 size-full object-cover" />
                          ) : null}
                          <span className={cn("relative line-clamp-2", (o.imageUrl || o.urlImage) && "ready-opt-photo")}>{o.label.trim()}</span>
                        </span>
                      ))}
                    </span>
                  </button>
                  <div>
                    <div className="label">We set it up for you</div>
                    <div className="flex flex-wrap gap-2">
                      {postingAs && (
                        <button type="button" className="ready-chip" onClick={() => openSettings("postas")}>
                          @{postingAs}
                        </button>
                      )}
                      {!postingAs && (
                        <button type="button" className="ready-chip" onClick={() => openSettings("anon")}>
                          {anon ? "🕶 Anonymous" : "🙂 Your name"}
                        </button>
                      )}
                      <button type="button" className="ready-chip" onClick={() => openSettings("topic")}>
                        🏷 {topicLabel(shownTopic)}
                      </button>
                      <button type="button" className="ready-chip" onClick={() => openSettings("who")}>
                        👥 {whoSummary}
                      </button>
                      <button type="button" className="ready-chip" onClick={() => openSettings("closes")}>
                        ⏱ {deadlineLabel}
                      </button>
                    </div>
                    <button type="button" className="mt-3 text-sm text-zinc-500 underline" onClick={() => openSettings(null)}>
                      Change settings
                    </button>
                  </div>
                </div>
              ) : (
                // "Change settings": DocuSign-style steps. One open at a time; a pick closes it and opens the next.
                <div className="space-y-2.5">
                  <Step id="question" n={1} title="Question" value={question.trim()} open={openSec} setOpen={setOpenSec}>
                    <input
                      id="title"
                      aria-label="Question"
                      className="input"
                      maxLength={TITLE_MAX}
                      value={question}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setTitleEdited(true);
                      }}
                    />
                    <button type="button" className="step-next" onClick={() => setOpenSec("topic")}>
                      Next
                    </button>
                  </Step>
                  <Step id="topic" n={2} title="Topic" value={topic ? topicLabel(topic) : `${topicLabel(shownTopic)} (picked for you)`} open={openSec} setOpen={setOpenSec}>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Topic">
                      {TOPICS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={shownTopic === t.id}
                          onClick={() => {
                            setTopic(t.id);
                            setOpenSec("anon");
                          }}
                          className={cn(
                            "rounded-full px-3 py-1.5 text-[13px] font-bold text-[#15112b] transition",
                            `qtile-${t.tone}`,
                            shownTopic === t.id ? "ring-2 ring-ink ring-offset-1" : "opacity-80 hover:opacity-100",
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </Step>
                  {isAdmin && (
                    <Step id="postas" n={3} title="Post as (admin)" value={postingAs ? `@${postingAs}` : "You"} open={openSec} setOpen={setOpenSec}>
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-500">@</span>
                        <input
                          id="post-as"
                          aria-label="Post as (admin) — username"
                          className="input"
                          placeholder="Leave empty to post as you"
                          maxLength={21}
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          value={postAs}
                          onChange={(e) => setPostAs(e.target.value.replace(/^@/, "").toLowerCase())}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-500">The battle shows as posted by this user. A new profile is created if the username doesn’t exist.</p>
                    </Step>
                  )}
                  {!postingAs && (
                    <Step id="anon" n={isAdmin ? 4 : 3} title="Post anonymously?" value={anon ? "Anonymous" : "Your name"} open={openSec} setOpen={setOpenSec}>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Post anonymously?">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={anon}
                          className={cn("qtile qtile-5 flex-col px-3 py-3.5 text-[15px]", anon && "ring-2 ring-ink ring-offset-2")}
                          onClick={() => {
                            setAnonChoice(true);
                            setOpenSec("who");
                          }}
                        >
                          🕶 Anonymous
                          <span className="text-xs font-medium opacity-80">Voters see “Anonymous”</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!anon}
                          className={cn("qtile qtile-2 flex-col px-3 py-3.5 text-[15px]", !anon && "ring-2 ring-ink ring-offset-2")}
                          onClick={() => {
                            setAnonChoice(false);
                            setOpenSec("who");
                          }}
                        >
                          🙂 Show my name
                          <span className="text-xs font-medium opacity-80">Voters see your username</span>
                        </button>
                      </div>
                    </Step>
                  )}
                  <Step id="who" n={isAdmin ? 5 : 4} title="Who should answer?" value={whoSummary} open={openSec} setOpen={setOpenSec}>
                    <div className="space-y-4">
                      <fieldset>
                        <legend className="label">Who can vote</legend>
                        <div className={cn("grid gap-2", audience.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
                          {audience.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              aria-pressed={shownVisibility === o.id}
                              onClick={() => setVisibility(o.id)}
                              className={cn("rounded-lg py-2 text-sm shadow-ring", shownVisibility === o.id ? "bg-accent-900 text-accent ring-1 ring-accent" : "bg-white text-ink")}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                        <p className="mt-1.5 text-xs text-zinc-500">{AUDIENCE.find((o) => o.id === shownVisibility)!.desc}</p>
                      </fieldset>
                      <div className="label !mb-0">Only some people? (optional)</div>
                      <ChipGroup
                        label="Parents"
                        options={[
                          { id: "YES", label: "Parents" },
                          { id: "NO", label: "Not parents" },
                        ]}
                        value={target.parents ? [target.parents] : []}
                        onChange={(v) => {
                          const next = v.find((x) => x !== target.parents) as "YES" | "NO" | undefined;
                          setTarget((t) => ({ ...t, parents: next, kidAges: next === "YES" ? t.kidAges : undefined }));
                        }}
                      />
                      {target.parents === "YES" && (
                        <ChipGroup
                          label="With kids aged (optional)"
                          options={KID_AGES.map((k) => ({ id: k.id, label: k.label }))}
                          value={target.kidAges ?? []}
                          onChange={(v) => setTarget((t) => ({ ...t, kidAges: v }))}
                        />
                      )}
                      <ChipGroup
                        label="Age"
                        options={AGE_RANGES.map((r) => ({ id: r.id, label: r.label }))}
                        value={target.ageRanges ?? []}
                        onChange={(v) => setTarget((t) => ({ ...t, ageRanges: v }))}
                      />
                      <ChipGroup
                        label="Men or women"
                        options={[
                          { id: "FEMALE", label: "Women" },
                          { id: "MALE", label: "Men" },
                        ]}
                        value={target.sexes ?? []}
                        onChange={(v) => setTarget((t) => ({ ...t, sexes: v as BattleTarget["sexes"] }))}
                      />
                      <div>
                        <label className="label" htmlFor="target-zips">
                          ZIP codes
                        </label>
                        <input
                          id="target-zips"
                          className="input"
                          inputMode="text"
                          autoCapitalize="characters"
                          autoCorrect="off"
                          placeholder="e.g. 10001, 11211"
                          maxLength={200}
                          value={zipText}
                          onChange={(e) => setZipText(e.target.value)}
                        />
                        {zipTargets.invalid.length > 0 ? (
                          <p className="mt-1.5 text-xs text-b">Not a real ZIP code or prefix: {zipTargets.invalid.join(", ")}</p>
                        ) : (
                          <p className="mt-1.5 text-xs text-zinc-500">Separate with commas. A shorter code like 941 matches every ZIP that starts with it.</p>
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <button type="button" className="step-next !mt-0" onClick={() => setOpenSec("closes")}>
                          Next
                        </button>
                        {targetCount > 0 && (
                          <button
                            type="button"
                            className="text-[13px] text-zinc-500 underline"
                            onClick={() => {
                              setTarget({});
                              setZipText("");
                            }}
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                    </div>
                  </Step>
                  <Step id="closes" n={isAdmin ? 6 : 5} title="Voting closes in" value={deadlineLabel} open={openSec} setOpen={setOpenSec}>
                    <ChipGroup
                      label="Voting closes in"
                      options={DEADLINE_PRESETS.map((d) => ({ id: String(d.hours), label: d.label }))}
                      value={[String(deadline)]}
                      onChange={(v) => {
                        setDeadline(Number(v[0] ?? 24));
                        setOpenSec(null);
                      }}
                      single
                    />
                  </Step>
                </div>
              )}
            </div>
            <div className="border-t border-ink/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
              {openLoops > 0 && (
                <p className="mb-2 text-center text-xs text-zinc-500">
                  {openLoops} open loop{openLoops > 1 ? "s" : ""} lowers your reach ·{" "}
                  <Link href="/you" className="underline">
                    close them
                  </Link>
                </p>
              )}
              <button className="btn-cta w-full py-3" disabled={busy || zipTargets.checking || zipTargets.invalid.length > 0} onClick={publish}>
                {busy ? "Publishing…" : "Publish & share"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** One step of "Change settings": a row with its current value; tap to open, the others close. */
function Step({
  id,
  n,
  title,
  value,
  open,
  setOpen,
  children,
}: {
  id: string;
  n: number;
  title: string;
  value: string;
  open: string | null;
  setOpen: (v: string | null) => void;
  children: React.ReactNode;
}) {
  const isOpen = open === id;
  return (
    <section className={cn("step", isOpen && "step-open")}>
      <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
        <span className={cn("step-num", isOpen && "step-num-on")}>{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">{title}</span>
          {!isOpen && <span className="block truncate text-[13px] text-accent">{value}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-zinc-500 transition-transform", isOpen && "rotate-180")} aria-hidden />
      </button>
      {isOpen && <div className="mt-3">{children}</div>}
    </section>
  );
}

function clean(o: OptionDraft) {
  return {
    label: o.label.trim(),
    imageUrl: o.imageUrl || undefined,
    url: o.url || undefined,
    urlTitle: o.urlTitle || undefined,
    urlImage: o.urlImage || undefined,
    priceCents: o.priceCents ?? undefined,
    currency: o.currency ?? undefined,
  };
}

export function ChipGroup({
  label,
  options,
  value,
  onChange,
  single,
}: {
  label: React.ReactNode;
  options: { id: string; label: string }[];
  value: string[];
  onChange: (v: string[]) => void;
  single?: boolean;
}) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o.id);
          return (
            <button
              type="button"
              key={o.id}
              aria-pressed={on}
              className={cn("chip", on && "chip-on")}
              onClick={() => {
                if (single) onChange([o.id]);
                else onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id]);
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
