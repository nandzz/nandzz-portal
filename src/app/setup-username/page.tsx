"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearPendingUsername, readPendingUsername } from "@/features/auth/lib/pending-username";
import { SignupProfileForm } from "@/features/auth/components/SignupProfileForm";
import { safeNextPath } from "@/lib/utils";
import { AUTH_RETURN_TO_KEY } from "@/lib/layout/appShell";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";

export default function SetupUsernamePage() {
  return (
    <Suspense>
      <SetupUsernameForm />
    </Suspense>
  );
}

function SetupUsernameForm() {
  const router = useRouter();
  const { t } = useLanguage();
  const [pendingUsername, setPendingUsername] = useState("");
  // An in-modal flow (e.g. booking) completes the username step INSIDE its own
  // auth modal, not on this page. It records where to return in
  // AUTH_RETURN_TO_KEY right before the OAuth redirect; only such flows write
  // that marker, so its presence is the signal to bounce back — the modal there
  // detects the missing profile and opens the username step. This covers every
  // booking host (widget, agent, bare profile), not just the widget route.
  // `bouncing` hides this page's form so it's never shown in that flow.
  const [bouncing, setBouncing] = useState(false);

  // Pre-fill the name claimed in the profile "claim your page" sheet.
  useEffect(() => {
    const pending = readPendingUsername();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time seed from browser storage (unavailable during SSR)
    if (pending) setPendingUsername(pending);
  }, []);
  useEffect(() => {
    let returnTo: string | null = null;
    try {
      returnTo = sessionStorage.getItem(AUTH_RETURN_TO_KEY);
    } catch {
      return;
    }
    const safeReturnTo = safeNextPath(returnTo, "");
    if (safeReturnTo) {
      try {
        sessionStorage.removeItem(AUTH_RETURN_TO_KEY);
      } catch {
        // ignore — removal is best-effort
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time redirect guard: hide this page's form while we navigate back to the modal flow
      setBouncing(true);
      router.replace(safeReturnTo);
    }
  }, [router]);

  // Bouncing back to a widget flow — render nothing so this page's form never
  // flashes; the widget's auth modal takes over.
  if (bouncing) return null;

  return (
    <div className="relative flex min-h-[calc(100vh-8rem)] items-center justify-center px-4">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[500px] w-[500px] rounded-full bg-violet-100/50 blur-3xl dark:bg-violet-950/25" />
      </div>

      <Card className="w-full max-w-md shadow-xl shadow-black/5 dark:shadow-black/20 border-border/60">
        <CardHeader className="text-center pb-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
          <img src="/logo.svg" alt="" aria-hidden className="mx-auto mb-4 h-12 w-12" />
          <CardTitle className="text-2xl font-bold">{t.setup.title}</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {/* Home signup: client or business is chosen here, on the same
              screen as the name and link. A fresh account lands on its own
              page with a full-page navigation (not router.push) so middleware
              re-runs with the new profile + session; a client transition to
              the brand-new route stalls on its first RSC fetch. */}
          <SignupProfileForm
            askAccountType
            initialUsername={pendingUsername}
            onUnauthenticated={() => router.push("/login")}
            onDone={({ username }) => {
              clearPendingUsername();
              window.location.assign(`/${username}`);
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
