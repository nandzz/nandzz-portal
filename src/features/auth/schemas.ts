import { z } from "zod";
import { isReservedUsername } from "@/lib/layout/appShell";

// Input schema for the setup-username profile claim Server Action. Runs at the
// POST-reachable action boundary, so it validates untrusted client input before
// the RPC. The username rule mirrors the client-side regex in SetupUsernamePage
// (`^[a-z0-9_-]{2,30}$`); the DB (`claim_signup_profile`) remains the final
// authority and still enforces uniqueness + its own validation.
export const USERNAME_PATTERN = /^[a-z0-9_-]{2,30}$/;
export const DISPLAY_NAME_MAX = 50;

export const claimSignupProfileSchema = z.object({
  username: z
    .string()
    .regex(USERNAME_PATTERN)
    .refine((u) => !isReservedUsername(u)),
  displayName: z.string().max(DISPLAY_NAME_MAX).nullable(),
});

export type ClaimSignupProfileInput = z.infer<typeof claimSignupProfileSchema>;
