"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useProfileStyle } from "@/contexts/ProfileStyleContext";
import { ShareMenu } from "@/features/spaces/components/ShareMenu";
import { cn } from "@/lib/utils";
import {
  SHARED_EVENT,
  dismissedKey,
  markProfileShared,
  readFlag,
  readProfileShared,
  requestOwnerAction,
  type OwnerAction,
} from "../ownerActions";

// Owner-only "Getting started" card on their own profile. Steps 1–4 are read
// from the profile itself; "shared your link" and the dismissal live in this
// browser only (localStorage). Hidden in Preview via [data-owner-only].

const completedKey = (profileId: string) => `nandzz:getting-started:completed:${profileId}`;

interface GettingStartedChecklistProps {
  profileId: string;
  username: string;
  displayName: string;
  isBusiness: boolean;
  hasAvatar: boolean;
  hasBio: boolean;
  hasLinks: boolean;
  hasContent: boolean;
  hasBooking: boolean;
}

type Stored = { shared: boolean; dismissed: boolean; completedBefore: boolean };

type Step = {
  id: string;
  label: string;
  action: string;
  done: boolean;
  run: OwnerAction | { href: string } | "share";
};

const pill =
  "inline-flex shrink-0 items-center rounded-full border border-violet-300/70 px-3 py-1 text-xs font-medium text-violet-700 transition-colors hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-950/40";

export function GettingStartedChecklist({
  profileId,
  username,
  displayName,
  isBusiness,
  hasAvatar,
  hasBio,
  hasLinks,
  hasContent,
  hasBooking,
}: GettingStartedChecklistProps) {
  const { t } = useLanguage();
  const g = t.gettingStarted;
  const style = useProfileStyle()?.style;
  const hasColors = !!(style?.backgroundColor || style?.buttonColor || style?.textColor);

  // Read after mount: localStorage isn't available on the server, and the card
  // shouldn't flash in then out for someone who already dismissed it.
  const [stored, setStored] = useState<Stored | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
    setStored({
      shared: readProfileShared(profileId),
      dismissed: readFlag(dismissedKey(profileId)),
      completedBefore: readFlag(completedKey(profileId)),
    });
    const onShared = () => setStored((s) => (s ? { ...s, shared: true } : s));
    window.addEventListener(SHARED_EVENT, onShared);
    return () => window.removeEventListener(SHARED_EVENT, onShared);
  }, [profileId]);

  const steps: Step[] = [
    { id: "avatar", label: g.avatarLabel, action: g.avatarAction, done: hasAvatar, run: "avatar" },
    { id: "bio", label: g.bioLabel, action: g.bioAction, done: hasBio, run: "editInfo" },
    { id: "links", label: g.linksLabel, action: g.linksAction, done: hasLinks, run: "editInfo" },
    { id: "colors", label: g.colorsLabel, action: g.colorsAction, done: hasColors, run: "style" },
    ...(isBusiness
      ? [{ id: "booking", label: g.bookingLabel, action: g.bookingAction, done: hasBooking, run: { href: "/dashboard/booking" } }]
      : []),
    { id: "content", label: g.contentLabel, action: g.contentAction, done: hasContent, run: { href: "/dashboard/contents" } },
    { id: "share", label: g.shareLabel, action: g.shareAction, done: !!stored?.shared, run: "share" },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const complete = doneCount === steps.length;

  // Finishing shows the "ready" state for this visit; from the next visit on
  // the card stays away (unless a step becomes undone again).
  useEffect(() => {
    if (!complete || !stored) return;
    try {
      localStorage.setItem(completedKey(profileId), "1");
    } catch {}
  }, [complete, stored, profileId]);

  if (!stored || stored.dismissed || (complete && stored.completedBefore)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissedKey(profileId), "1");
    } catch {}
    setStored({ ...stored, dismissed: true });
  };

  return (
    <section
      data-owner-only
      aria-labelledby="getting-started-title"
      className="mx-auto mt-8 w-full max-w-xl rounded-2xl border border-border/60 bg-background/85 p-5 shadow-sm backdrop-blur-sm animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="getting-started-title" className="text-base font-semibold tracking-tight">
            {complete ? g.allSetTitle : g.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{complete ? g.allSetDesc : g.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={g.dismiss}
          title={g.dismiss}
          className="-mr-1.5 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={doneCount}
        >
          <div
            className="h-full rounded-full bg-violet-600 transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{ width: `${(doneCount / steps.length) * 100}%` }}
          />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {g.progress.replace("{done}", String(doneCount)).replace("{total}", String(steps.length))}
        </span>
      </div>

      {!complete && (
        <ul className="mt-4 divide-y divide-border/50">
          {steps.map((step) => (
            <li key={step.id} className="flex items-center gap-3 py-2.5">
              <span
                aria-hidden
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                  step.done ? "border-violet-600 bg-violet-600 text-white" : "border-muted-foreground/40",
                )}
              >
                {step.done && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <span className={cn("min-w-0 flex-1 text-sm", step.done && "text-muted-foreground line-through")}>
                {step.label}
                {step.done && <span className="sr-only"> ({g.done})</span>}
              </span>
              {!step.done && <StepAction step={step} profileId={profileId} username={username} displayName={displayName} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StepAction({
  step,
  profileId,
  username,
  displayName,
}: {
  step: Step;
  profileId: string;
  username: string;
  displayName: string;
}) {
  if (step.run === "share") {
    return (
      <ShareMenu
        url={`/${username}`}
        title={`${displayName} on Nandzz`}
        triggerClassName={pill}
        triggerContent={step.action}
        onShared={() => markProfileShared(profileId)}
      />
    );
  }
  if (typeof step.run === "object") {
    return (
      <Link href={step.run.href} className={pill}>
        {step.action}
      </Link>
    );
  }
  const action = step.run;
  return (
    <button type="button" onClick={() => requestOwnerAction(action)} className={pill}>
      {step.action}
    </button>
  );
}
