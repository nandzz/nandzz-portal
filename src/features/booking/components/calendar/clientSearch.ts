"use client";

import { useEffect, useState } from "react";
import type { CustomerSummary } from "./WidgetCustomers";

// Existing-client lookup shared by the owner's booking flows (manual booking,
// "Verifica disponibilità"). Reads the same customers view as the dashboard's
// Customers tab (widget_customers_summary), scoped to the location.

/**
 * Lazily loads this location's clients once `enabled` turns true. `null` ⇒ not
 * loaded yet. A failure resolves to `[]` so callers simply hide the search —
 * the owner can still type a new client. Bump `reloadKey` to refetch (e.g.
 * after a booking added a new client).
 */
export function useOwnerCustomers(
  instanceId: string,
  locationId: string | null,
  enabled: boolean,
  reloadKey = 0,
): CustomerSummary[] | null {
  const [state, setState] = useState<{ key: string; customers: CustomerSummary[] } | null>(null);
  const key = `${instanceId}|${locationId ?? ""}|${reloadKey}`;

  useEffect(() => {
    if (!enabled || state?.key === key) return;
    let cancelled = false;
    const qs = new URLSearchParams({ view: "customers", loc: locationId ?? "" });
    fetch(`/api/widgets/${instanceId}/dashboard?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : { customers: [] }))
      .then((data: { customers?: CustomerSummary[] }) => {
        if (!cancelled) setState({ key, customers: data.customers ?? [] });
      })
      .catch(() => {
        if (!cancelled) setState({ key, customers: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, state?.key, instanceId, locationId]);

  // Keep showing the previous list while a reload is in flight.
  return state?.customers ?? null;
}

/** Name / email substring, or ≥3 phone digits, case-insensitive. */
export function matchCustomers(
  customers: CustomerSummary[] | null,
  query: string,
  limit: number,
): CustomerSummary[] {
  const q = query.trim().toLowerCase();
  if (!q || !customers) return [];
  const digits = q.replace(/\D/g, "");
  return customers
    .filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits)),
    )
    .slice(0, limit);
}
