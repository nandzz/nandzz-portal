"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Apple,
  Brain,
  Briefcase,
  Camera,
  Car,
  Check,
  Dumbbell,
  Flower2,
  GraduationCap,
  HandHeart,
  Music,
  PartyPopper,
  PawPrint,
  PenTool,
  PersonStanding,
  Scissors,
  Search,
  ShoppingBag,
  Smile,
  Sparkles,
  Stethoscope,
  Store,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  BUSINESS_CATEGORIES,
  businessCategoryLabel,
  type BusinessCategory,
} from "../domain/business-category";

export const BUSINESS_CATEGORY_ICONS: Record<BusinessCategory, LucideIcon> = {
  hair_salon: Scissors,
  barber: Scissors,
  beauty: Sparkles,
  spa_massage: Flower2,
  tattoo_piercing: PenTool,
  fitness: Dumbbell,
  yoga_pilates: PersonStanding,
  personal_trainer: Activity,
  medical: Stethoscope,
  dental: Smile,
  physiotherapy: HandHeart,
  psychology: Brain,
  nutrition: Apple,
  pet_care: PawPrint,
  photography: Camera,
  education: GraduationCap,
  music_dance: Music,
  consulting: Briefcase,
  events: PartyPopper,
  home_services: Wrench,
  automotive: Car,
  retail: ShoppingBag,
  other: Store,
};

// Searchable, bounded-height category grid. Shared by the Switch-to-Business
// dialog and the signup step, which asks for the category up front.
export function BusinessCategoryPicker({
  value,
  onChange,
  invalid = false,
  className,
}: {
  value: BusinessCategory | null;
  onChange: (category: BusinessCategory) => void;
  /** Highlights the group when the form was submitted without a pick. */
  invalid?: boolean;
  className?: string;
}) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState("");

  // "Other" always sorts last; the rest alphabetically in the visitor's language.
  const options = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale);
    return BUSINESS_CATEGORIES.map((c) => ({ id: c, label: businessCategoryLabel(c, locale) }))
      .filter((o) => !q || o.label.toLocaleLowerCase(locale).includes(q))
      .sort((a, b) =>
        a.id === "other" ? 1 : b.id === "other" ? -1 : a.label.localeCompare(b.label, locale)
      );
  }, [query, locale]);

  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor="business-category-search">{t.nav.businessCategoryLabel}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="business-category-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.nav.businessCategorySearch}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          className="pl-9"
        />
      </div>
      {/* Bounded height: 23 categories never push the address off-screen. */}
      <div className="relative">
        <div
          role="radiogroup"
          aria-label={t.nav.businessCategoryLabel}
          className="scrollbar-hide grid max-h-52 grid-cols-1 gap-1.5 overflow-y-auto pb-4 sm:grid-cols-2"
        >
          {options.map(({ id, label }) => {
            const Icon = BUSINESS_CATEGORY_ICONS[id];
            const selected = value === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange(id)}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm",
                  "transition-[transform,background-color,border-color] duration-150 ease-out active:scale-[0.97]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "border-violet-500/60 bg-violet-500/10 text-foreground"
                    : invalid
                    ? "border-destructive/40 hover:bg-accent"
                    : "border-border/60 hover:bg-accent"
                )}
              >
                <Icon
                  aria-hidden
                  className={cn("h-4 w-4 shrink-0", selected ? "text-violet-600" : "text-muted-foreground")}
                />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {selected && <Check aria-hidden className="h-4 w-4 shrink-0 text-violet-600" />}
              </button>
            );
          })}
          {options.length === 0 && (
            <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
              {t.nav.businessCategoryNone}
            </p>
          )}
        </div>
        {/* Edge fade hints there's more below without a scrollbar. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-background to-transparent" />
      </div>
    </div>
  );
}
