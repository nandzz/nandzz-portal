import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeColorSync } from "@/components/theme-color-sync";
import { InAppLinkFix } from "@/components/in-app-link-fix";
import { PostHogInit } from "@/components/posthog-init";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ChromeProvider } from "@/contexts/ChromeContext";
import { AppChrome } from "@/components/layout/AppChrome";
import { AuthProvider } from "@/features/auth/AuthContext";
import { type Locale } from "@/lib/i18n/translations";
import { getServerTranslations, getCurrentLocale } from "@/lib/i18n/server";
import { getTranslations } from "@/lib/i18n/dictionaries";
import { createClient } from "@/lib/supabase/server";
import { getChromeProfile } from "@/features/analytics/server";
import { getEntitlementsLookup } from "@/lib/plan";
import { SIDEBAR_COLLAPSED_COOKIE } from "@/lib/layout/appShell";
import { cookies } from "next/headers";
// Direct path, not the barrel: from a Server Component the barrel turns every
// legal client component (forms + zod) into client code for every page.
import { TermsUpdateBanner } from "@/features/legal/components/TermsUpdateBanner";
import { getTermsAcceptanceStatus } from "@/features/legal/server";
import type { PlanEntitlements, Profile } from "@/lib/types";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

const OG_LOCALES: Record<Locale, string> = {
  en: "en_US",
  pt: "pt_BR",
  fr: "fr_FR",
  es: "es_ES",
  ja: "ja_JP",
  de: "de_DE",
  it: "it_IT",
};

// Edge-to-edge on every route, not just profiles. With `viewport-fit=cover`
// the page itself paints behind the status bar / Safari toolbars (the Navbar and
// MobileTabBar pad by the safe-area insets). Without it, iOS Safari fills those
// strips with a color it sampled earlier and doesn't refresh on client
// navigation — so a profile's custom color stuck to every other page.
export const viewport: Viewport = {
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getServerTranslations(), getCurrentLocale()]);
  return {
    metadataBase: new URL("https://nandzz.com"),
    icons: {
      icon: [
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
        { url: "/favicon.ico" },
      ],
      apple: [{ url: "/apple-touch-icon.png" }],
      other: [
        { rel: "manifest", url: "/site.webmanifest" },
      ],
    },
    title: {
      default: t.meta.rootTitle,
      template: t.meta.rootTitleTemplate,
    },
    description: t.meta.rootDescription,
    keywords: [
      "branded business page",
      "online booking page",
      "book appointments online",
      "link in bio with booking",
      "content, links and bookings on one page",
      "small business scheduling",
      "booking link for Instagram bio",
      "Linktree alternative with booking",
    ],
    authors: [{ name: "nandzz" }],
    creator: "nandzz",
    openGraph: {
      type: "website",
      locale: OG_LOCALES[locale],
      url: "https://nandzz.com",
      siteName: "Nandzz",
      title: t.meta.rootTitle,
      description: t.meta.rootOgDescription,
      images: [{ url: "/logo.png", alt: "Nandzz" }],
    },
    twitter: {
      card: "summary_large_image",
      title: t.meta.rootTitle,
      description: t.meta.rootOgDescription,
      creator: "@nandzz",
      images: ["/logo.png"],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Everything here is independent, so resolve it concurrently — on a cold
  // instance each await is a Supabase round-trip, and chaining them was a
  // visible chunk of first-request latency.
  const supabase = await createClient();
  const [initialLocale, { data: claimsData }, cookieStore] = await Promise.all([
    getCurrentLocale(),
    supabase.auth.getClaims(),
    cookies(),
  ]);
  const initialUserId = claimsData?.claims?.sub ?? null;
  // null = the user never chose (a new account): the sidebar starts open.
  const sidebarCookie = cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value;
  const initialSidebarCollapsed = sidebarCookie === undefined ? null : sidebarCookie === "1";

  let initialProfile: Profile | null = null;
  let initialEntitlements: PlanEntitlements | undefined;
  let needsTermsAcceptance = false;
  if (initialUserId) {
    const [profile, terms, entitlementsFor] = await Promise.all([
      getChromeProfile(supabase, initialUserId),
      getTermsAcceptanceStatus(supabase, initialUserId),
      getEntitlementsLookup(),
    ]);
    initialProfile = profile;
    initialEntitlements = entitlementsFor(profile?.plan_slug);
    // Only users who finished signup (have a profile) are asked to re-accept;
    // mid-signup users accept when they claim their username.
    needsTermsAcceptance = !!profile && terms.needsAcceptance;
  }

  return (
    <html
      lang={initialLocale}
      className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-screen flex flex-col" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <ThemeColorSync />
          <InAppLinkFix />
          {/* English ships in the client bundle; other languages come with the page */}
          <LanguageProvider
            initialLocale={initialLocale}
            initialTranslations={initialLocale === "en" ? undefined : getTranslations(initialLocale)}
          >
            <ChromeProvider>
              <AuthProvider
                initialUserId={initialUserId}
                initialProfile={initialProfile}
                initialEntitlements={initialEntitlements}
              >
                <PostHogInit />
                <AppChrome initialCollapsed={initialSidebarCollapsed}>{children}</AppChrome>
                {needsTermsAcceptance && <TermsUpdateBanner />}
              </AuthProvider>
            </ChromeProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
