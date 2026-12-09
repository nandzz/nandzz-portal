"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Briefcase, Check, ChevronRight, Loader2, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { isReservedUsername } from "@/lib/layout/appShell";
import type { ProfileAddress } from "@/lib/types";
import { useLanguage } from "@/contexts/LanguageContext";
import { markWelcomePending } from "@/lib/onboarding/welcomeFlag";
import { SignupLegalNotice } from "@/features/legal/components/SignupLegalNotice";
import { AddressAutocomplete } from "@/features/profile/components/AddressAutocomplete";
import {
  BUSINESS_CATEGORY_ICONS,
  BusinessCategoryPicker,
} from "@/features/profile/components/BusinessCategoryPicker";
import { becomeBusiness } from "@/features/profile/actions/become-business";
import {
  businessCategoryLabel,
  isGeocodedAddress,
  type BusinessCategory,
} from "@/features/profile/domain/business-category";
import { claimSignupProfile } from "../actions/claim-signup-profile";
import { checkUsernameAvailability } from "../actions/check-username";
import { mapAuthError } from "../error-messages";
import { DISPLAY_NAME_MAX, USERNAME_PATTERN } from "../schemas";

export type AccountType = "personal" | "business";

export type SignupProfileResult = {
  username: string;
  displayName: string;
  accountType: AccountType;
};

type Field = "accountType" | "name" | "username" | "category" | "address";
type Errors = Partial<Record<Field | "form", string>>;
type Availability = "idle" | "checking" | "available" | "taken";

const CHECK_DEBOUNCE_MS = 400;

// Cleans what is typed in the link field as it is typed: lowercase, accents
// dropped, spaces → "-", anything else not allowed removed. Keeps a trailing
// "-" so typing "maria-" isn't fought.
export function normalizeUsernameInput(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s.]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 30);
}

// First free "<base>-2" … "<base>-9", or null.
async function findFreeVariant(base: string): Promise<string | null> {
  for (let i = 2; i <= 9; i++) {
    const candidate = `${base.slice(0, 28)}-${i}`;
    if ((await checkUsernameAvailability(candidate)) === "available") return candidate;
  }
  return null;
}

// A link suggested from the name ("Maria Rossi" → "maria-rossi").
export function usernameFromName(name: string): string {
  return normalizeUsernameInput(name.trim()).replace(/^[-_]+|[-_]+$/g, "");
}

/**
 * The last signup step, shared by `/setup-username` and the `AuthForm` "setup"
 * view (page + booking modal): who you are (client or business), your name,
 * your link — and for a business its category + address — on one screen, with
 * each error shown under the field it belongs to.
 *
 * `askAccountType=false` (booking modal) skips the choice: the visitor is a
 * client mid-booking. A business choice creates the profile, then flips it to
 * business in a second call; if that flip fails the account still exists and
 * the post-signup welcome dialog offers the switch again.
 */
export function SignupProfileForm({
  askAccountType,
  initialDisplayName = "",
  initialUsername = "",
  ctaLabel,
  onDone,
  onUnauthenticated,
}: {
  askAccountType: boolean;
  initialDisplayName?: string;
  /** A link already chosen (the "claim your page" sheet). */
  initialUsername?: string;
  ctaLabel?: string;
  onDone: (result: SignupProfileResult) => void;
  onUnauthenticated?: () => void;
}) {
  const { t, locale } = useLanguage();
  const ids = useId();
  const fieldId = (f: Field) => `${ids}-${f}`;
  const msgId = (f: Field) => `${ids}-${f}-msg`;

  const [accountType, setAccountType] = useState<AccountType | null>(
    askAccountType ? null : "personal"
  );
  const [name, setName] = useState(initialDisplayName);
  const [username, setUsername] = useState(
    () => normalizeUsernameInput(initialUsername) || usernameFromName(initialDisplayName)
  );
  // Once the link is typed (or came from the claim sheet) the name stops
  // rewriting it.
  const [usernameTouched, setUsernameTouched] = useState(!!initialUsername);
  // Set by "Change" on the link preview: shows the link as an editable field.
  const [linkEditing, setLinkEditing] = useState(false);
  const [category, setCategory] = useState<BusinessCategory | null>(null);
  // A picked category collapses to one row; "Change" reopens the grid.
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [address, setAddress] = useState<ProfileAddress | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [availability, setAvailability] = useState<Availability>("idle");
  const [loading, setLoading] = useState(false);

  // The claim sheet value arrives from browser storage after the first render.
  useEffect(() => {
    if (!initialUsername) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seed from a value read from browser storage after mount
    setUsername(normalizeUsernameInput(initialUsername));
    setUsernameTouched(true);
  }, [initialUsername]);

  const isBusiness = accountType === "business";
  const formatOk = USERNAME_PATTERN.test(username);
  const reserved = formatOk && isReservedUsername(username);

  // Live availability, debounced; a newer keystroke cancels an older answer.
  const checkSeq = useRef(0);
  useEffect(() => {
    const seq = ++checkSeq.current;
    if (!formatOk || reserved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the async check when the link can't be checked
      setAvailability("idle");
      return;
    }
    setAvailability("checking");
    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(username);
        if (seq !== checkSeq.current) return;
        if (res === "taken" && !usernameTouched) {
          // The link came from the name: quietly find a free variant
          // (maria-rossi-2, -3, …) instead of making them solve it.
          const alt = await findFreeVariant(username);
          if (seq !== checkSeq.current) return;
          if (alt) {
            setUsername(alt);
            return;
          }
        }
        setAvailability(res === "taken" ? "taken" : res === "available" ? "available" : "idle");
      } catch {
        if (seq === checkSeq.current) setAvailability("idle");
      }
    }, CHECK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [username, formatOk, reserved, usernameTouched]);

  const clearError = (f: Field | "form") =>
    setErrors((e) => (e[f] || e.form ? { ...e, [f]: undefined, form: undefined } : e));

  const onNameChange = (value: string) => {
    setName(value);
    clearError("name");
    if (!usernameTouched) {
      setUsername(usernameFromName(value));
      clearError("username");
    }
  };

  const onUsernameChange = (value: string) => {
    setUsername(normalizeUsernameInput(value));
    setUsernameTouched(true);
    clearError("username");
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (!accountType) next.accountType = t.setup.chooseAccountType;
    const trimmedName = name.trim();
    if (!trimmedName) next.name = t.setup.nameRequired;
    else if (trimmedName.length > DISPLAY_NAME_MAX) next.name = t.setup.nameTooLong;
    if (!formatOk) next.username = t.setup.usernameInvalid;
    else if (reserved) next.username = t.setup.usernameReserved;
    else if (availability === "taken") next.username = t.setup.usernameTaken;
    if (isBusiness) {
      if (!category) next.category = t.setup.categoryRequired;
      if (!isGeocodedAddress(address)) next.address = t.setup.addressRequired;
    }
    return next;
  };

  const focusFirst = (errs: Errors) => {
    const order: Field[] = ["accountType", "name", "username", "category", "address"];
    const first = order.find((f) => errs[f]);
    if (!first) return;
    const el =
      first === "category"
        ? document.getElementById("business-category-search")
        : document.getElementById(fieldId(first));
    el?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      focusFirst(errs);
      return;
    }

    setLoading(true);
    const displayName = name.trim();
    try {
      const result = await claimSignupProfile({ username, displayName });
      if (!result.ok) {
        const map: Errors =
          result.error === "UNAUTHENTICATED"
            ? {}
            : result.error === "USERNAME_TAKEN"
            ? { username: t.setup.usernameTaken }
            : result.error === "RESERVED_USERNAME"
            ? { username: t.setup.usernameReserved }
            : result.error === "INVALID_USERNAME"
            ? { username: t.setup.usernameInvalid }
            : result.error === "INVALID_DISPLAY_NAME"
            ? { name: t.setup.nameTooLong }
            : // Never surface the raw server message; map to safe localized copy.
              { form: mapAuthError(result.message, t) };
        if (result.error === "UNAUTHENTICATED") {
          if (onUnauthenticated) onUnauthenticated();
          else setErrors({ form: t.common.error });
          return;
        }
        if (result.error === "USERNAME_TAKEN") setAvailability("taken");
        setErrors(map);
        focusFirst(map);
        return;
      }

      if (isBusiness && category && address && isGeocodedAddress(address)) {
        // The profile exists now; a failed flip must not strand the visitor on
        // this step (the link is taken by them). The welcome dialog on their
        // new page offers the switch again.
        const res = await becomeBusiness({ category, address }).catch(() => null);
        if (!res?.ok) markWelcomePending();
      }

      onDone({ username, displayName, accountType: accountType ?? "personal" });
    } catch {
      setErrors({ form: t.common.error });
    } finally {
      setLoading(false);
    }
  };

  const fieldClass =
    "bg-muted/50 border-border/60 focus:border-violet-500/50 focus:bg-background transition-colors";
  // Sections that appear after an answer slide in once; reduced motion just shows them.
  const reveal =
    "animate-in fade-in slide-in-from-top-1 duration-200 ease-out motion-reduce:animate-none";

  // Asked as "Do you have a business?" rather than "client or business":
  // business owners read "client" as "I'm Nandzz's client" and picked it.
  const accountOptions = [
    { id: "business" as const, icon: Briefcase, title: t.setup.hasBusinessYes },
    { id: "personal" as const, icon: User, title: t.setup.hasBusinessNo },
  ];

  // The link is derived from the name, so most people never touch it: it shows
  // as a preview line and only turns into a field when there's something to fix
  // or the visitor taps "Change".
  const linkProblem =
    !!errors.username || (!!name.trim() && (!formatOk || reserved)) || availability === "taken";
  const showLinkEditor = linkEditing || usernameTouched || linkProblem;

  const linkStatusIcon =
    availability === "checking" ? (
      <Loader2 aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
    ) : availability === "available" && !reserved ? (
      <Check aria-hidden className="h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400" />
    ) : null;

  const linkMessage = (() => {
    const bad = (text: string) => (
      <span className="flex items-center gap-1 text-destructive">
        <X aria-hidden className="h-3.5 w-3.5 shrink-0" />
        {text}
      </span>
    );
    if (errors.username) return bad(errors.username);
    if (username && formatOk && reserved) return bad(t.setup.usernameReserved);
    if (availability === "taken") return bad(t.setup.usernameTaken);
    if (availability === "checking") {
      return (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Loader2 aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin" />
          {t.setup.linkChecking}
        </span>
      );
    }
    if (availability === "available") {
      return (
        <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
          <Check aria-hidden className="h-3.5 w-3.5 shrink-0" />
          {t.setup.linkAvailable}
        </span>
      );
    }
    return <span className="text-muted-foreground">{t.setup.linkHint}</span>;
  })();

  const CategoryIcon = category ? BUSINESS_CATEGORY_ICONS[category] : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {askAccountType && (
        <div className="space-y-2.5">
          <p id={`${ids}-accountType-q`} className="text-center text-lg font-semibold">
            {t.setup.accountTypeLabel}
          </p>
          {/* Two full-width, full-label options (soft fill, hairline border, an
              arrow): they must read as "tap one of these" to anyone. */}
          <div
            role="radiogroup"
            id={fieldId("accountType")}
            tabIndex={-1}
            aria-labelledby={`${ids}-accountType-q`}
            aria-describedby={errors.accountType ? msgId("accountType") : undefined}
            className="flex flex-col gap-2.5 outline-none"
          >
            {accountOptions.map(({ id, icon: Icon, title }) => {
              const selected = accountType === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setAccountType(id);
                    clearError("accountType");
                  }}
                  className={cn(
                    "group flex h-14 w-full items-center gap-3 rounded-2xl border px-3.5 text-left text-[15px] font-medium",
                    "transition-[transform,border-color,background-color,color,box-shadow] duration-150 ease-out active:scale-[0.98]",
                    "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/20",
                    selected
                      ? "border-violet-500 bg-violet-500/[0.06] ring-4 ring-violet-500/10"
                      : accountType
                      ? "border-border/70 bg-transparent text-muted-foreground hover:border-foreground/20 hover:text-foreground"
                      : errors.accountType
                      ? "border-destructive/50 bg-muted/40 hover:bg-muted/70"
                      : "border-border/70 bg-muted/40 hover:border-foreground/20 hover:bg-muted/70"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-150",
                      selected
                        ? "bg-violet-600 text-white"
                        : "bg-background text-foreground/70 ring-1 ring-border/70 group-hover:text-violet-600"
                    )}
                  >
                    <Icon aria-hidden className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">{title}</span>
                  {selected ? (
                    <Check aria-hidden className="h-5 w-5 shrink-0 text-violet-600" />
                  ) : (
                    <ChevronRight
                      aria-hidden
                      className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                    />
                  )}
                </button>
              );
            })}
          </div>
          {errors.accountType && (
            <p id={msgId("accountType")} className="text-center text-xs text-destructive">
              {errors.accountType}
            </p>
          )}
        </div>
      )}

      {accountType && (
        <div key={accountType} className={cn("space-y-5", askAccountType && reveal)}>
          <div className="space-y-2">
            <Label htmlFor={fieldId("name")}>
              {isBusiness ? t.setup.nameLabelBusiness : t.setup.nameLabelPersonal}
            </Label>
            <Input
              id={fieldId("name")}
              placeholder={isBusiness ? t.setup.namePlaceholderBusiness : t.setup.namePlaceholderPersonal}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete={isBusiness ? "organization" : "name"}
              autoFocus
              aria-invalid={!!errors.name || undefined}
              aria-describedby={errors.name ? msgId("name") : `${ids}-link-preview`}
              className={cn(fieldClass, "h-10")}
            />
            {errors.name && (
              <p id={msgId("name")} className="text-xs text-destructive">
                {errors.name}
              </p>
            )}

            {!showLinkEditor && (
              <div
                id={`${ids}-link-preview`}
                className="flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground"
              >
                <span className="shrink-0">{t.setup.yourPage}</span>
                <span className="min-w-0 truncate font-medium text-foreground">
                  nandzz.com/{username || "…"}
                </span>
                {linkStatusIcon}
                {username && (
                  <button
                    type="button"
                    onClick={() => setLinkEditing(true)}
                    className="ml-auto shrink-0 rounded px-1 font-medium text-violet-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-violet-400"
                  >
                    {t.claimPage.change}
                  </button>
                )}
              </div>
            )}
          </div>

          {showLinkEditor && (
            <div className={cn("space-y-2", reveal)}>
              <Label htmlFor={fieldId("username")}>
                {isBusiness ? t.setup.linkLabelBusiness : t.setup.linkLabelPersonal}
              </Label>
              <div
                className={cn(
                  "flex h-10 items-center overflow-hidden rounded-lg border bg-muted/50 transition-colors",
                  "focus-within:border-violet-500/50 focus-within:bg-background focus-within:ring-3 focus-within:ring-ring/50",
                  linkProblem
                    ? "border-destructive ring-3 ring-destructive/20 focus-within:ring-destructive/20"
                    : "border-border/60"
                )}
              >
                <span className="select-none pl-2.5 text-base text-muted-foreground md:text-sm">
                  nandzz.com/
                </span>
                <input
                  id={fieldId("username")}
                  value={username}
                  onChange={(e) => onUsernameChange(e.target.value)}
                  placeholder={isBusiness ? "salone-bella" : "maria-rossi"}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  autoFocus={linkEditing && !usernameTouched}
                  maxLength={30}
                  aria-invalid={linkProblem || undefined}
                  aria-describedby={msgId("username")}
                  className="h-full min-w-0 flex-1 bg-transparent pr-2.5 text-base outline-none placeholder:text-muted-foreground/60 md:text-sm"
                />
              </div>
              <p id={msgId("username")} aria-live="polite" className="text-xs">
                {linkMessage}
              </p>
            </div>
          )}

          {isBusiness && (
            <>
              <div className="space-y-2">
                {category && !categoryOpen && CategoryIcon ? (
                  <>
                    <Label>{t.nav.businessCategoryLabel}</Label>
                    <div className="flex h-10 items-center gap-2.5 rounded-lg border border-violet-500/40 bg-violet-500/5 px-3 text-sm">
                      <CategoryIcon aria-hidden className="h-4 w-4 shrink-0 text-violet-600" />
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {businessCategoryLabel(category, locale)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCategoryOpen(true)}
                        className="shrink-0 rounded px-1 text-xs font-medium text-violet-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-violet-400"
                      >
                        {t.claimPage.change}
                      </button>
                    </div>
                  </>
                ) : (
                  <BusinessCategoryPicker
                    value={category}
                    onChange={(c) => {
                      setCategory(c);
                      setCategoryOpen(false);
                      clearError("category");
                    }}
                    invalid={!!errors.category}
                  />
                )}
                {errors.category && (
                  <p className="text-xs text-destructive">{errors.category}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor={fieldId("address")}>{t.nav.businessAddressLabel}</Label>
                <div
                  className={cn(
                    errors.address && "rounded-lg ring-3 ring-destructive/20 [&_input]:border-destructive"
                  )}
                >
                  <AddressAutocomplete
                    id={fieldId("address")}
                    value={address}
                    onChange={(a) => {
                      setAddress(a);
                      clearError("address");
                    }}
                    placeholder={t.settings.addressPlaceholder}
                  />
                </div>
                <p className={cn("text-xs", errors.address ? "text-destructive" : "text-muted-foreground")}>
                  {errors.address ?? t.nav.businessAddressHint}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {errors.form && (
        <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-3 py-2">
          <p className="text-sm text-destructive">{errors.form}</p>
        </div>
      )}

      {/* No button until the question is answered: "Create my account" would
          read as a default "No". The answer itself is the next step. */}
      {accountType && (
        <div className={cn("space-y-5", askAccountType && reveal)}>
          <Button type="submit" className="h-10 w-full" disabled={loading}>
            {loading
              ? t.setup.settingUp
              : ctaLabel ?? (isBusiness ? t.setup.createBusiness : t.setup.createPersonal)}
          </Button>
          <SignupLegalNotice />
        </div>
      )}
    </form>
  );
}
