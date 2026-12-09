import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

// Token-hash email links (password recovery). Unlike the PKCE `?code=` flow in
// /auth/callback, verifying a token hash needs no code-verifier cookie from the
// browser that requested the email — so the link works when opened in a mail
// app's in-app browser or on another device. The Supabase "Reset password"
// email template must point here:
//   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password
const EMAIL_OTP_TYPES: EmailOtpType[] = [
  "recovery",
  "signup",
  "invite",
  "magiclink",
  "email_change",
  "email",
];

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || origin;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const isRecovery = type === "recovery";
  const next = safeNextPath(
    searchParams.get("next"),
    isRecovery ? "/auth/reset-password" : "/dashboard/contents"
  );

  if (tokenHash && type && EMAIL_OTP_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${base}${next}`);
  }

  return NextResponse.redirect(
    isRecovery ? `${base}/forgot-password?error=link_expired` : `${base}/login?error=auth`
  );
}
