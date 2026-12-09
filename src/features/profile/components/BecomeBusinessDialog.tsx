"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ProfileAddress } from "@/lib/types";
import { useLanguage } from "@/contexts/LanguageContext";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { BusinessCategoryPicker } from "./BusinessCategoryPicker";
import { becomeBusiness } from "../actions/become-business";
import {
  isBusinessCategory,
  isGeocodedAddress,
  type BusinessCategory,
} from "../domain/business-category";

interface BecomeBusinessDialogProps {
  open: boolean;
  onClose: () => void;
  /** Pre-fill from the profile (an address set earlier, a category from a past switch). */
  initialCategory?: string | null;
  initialAddress?: ProfileAddress | null;
  /** Runs after the switch is persisted (the dialog already dispatched `profile-updated`). */
  onSuccess?: () => void;
}

// Replaces the plain "Switch to Business?" confirm: a business must say what it
// is (category) and where it is (Places-picked address with coordinates) so it
// can later be filtered by category and placed on a map.
export function BecomeBusinessDialog({
  open,
  onClose,
  initialCategory,
  initialAddress,
  onSuccess,
}: BecomeBusinessDialogProps) {
  const { t } = useLanguage();
  const [category, setCategory] = useState<BusinessCategory | null>(
    isBusinessCategory(initialCategory) ? initialCategory : null
  );
  const [address, setAddress] = useState<ProfileAddress | null>(initialAddress ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addressOk = isGeocodedAddress(address);
  // Typed something but never picked a suggestion → nudge, don't block silently.
  const addressNeedsPick = !!address?.formatted?.trim() && !addressOk;
  const canSubmit = !!category && addressOk && !busy;

  const close = () => {
    if (busy) return;
    setError("");
    onClose();
  };

  const submit = async () => {
    if (!canSubmit || !category || !address || !addressOk) return;
    setBusy(true);
    setError("");
    const res = await becomeBusiness({ category, address });
    setBusy(false);
    if (!res.ok) {
      setError(t.nav.switchToBusinessError);
      return;
    }
    window.dispatchEvent(new Event("profile-updated"));
    onSuccess?.();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} title={t.nav.switchToBusinessTitle} maxWidthClass="max-w-lg">
      <p className="text-sm text-muted-foreground mb-5">{t.nav.switchToBusinessDesc}</p>

      <BusinessCategoryPicker value={category} onChange={setCategory} className="mb-5" />

      <div className="space-y-2 mb-6">
        <Label htmlFor="business-address">{t.nav.businessAddressLabel}</Label>
        <AddressAutocomplete
          id="business-address"
          value={address}
          onChange={setAddress}
          placeholder={t.settings.addressPlaceholder}
        />
        <p className={cn("text-xs", addressNeedsPick ? "text-amber-600" : "text-muted-foreground")}>
          {t.nav.businessAddressHint}
        </p>
      </div>

      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close} disabled={busy}>
          {t.common.cancel}
        </Button>
        <Button onClick={submit} disabled={!canSubmit}>
          {t.nav.switchToBusinessConfirm}
        </Button>
      </div>
    </Dialog>
  );
}
