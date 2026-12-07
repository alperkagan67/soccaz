import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Outfit, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { BottomNav } from "@/components/BottomNav";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_STIL } from "@/lib/look-hinweis";
import { lookHinweisAn } from "@/server/look-schalter-cache";
import { gesperrtFuerNutzer } from "@/lib/turnier-only";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { InstallHintMitStand } from "@/components/InstallHintMitStand";
import { LadenStil } from "@/components/LadenStil";
import { StagingBanner } from "@/components/StagingBanner";
import { PwaRegister } from "@/components/PwaRegister";
import { HtmlLang } from "@/components/HtmlLang";
import { getLocale, getT } from "@/server/locale";
import { getCurrentUser } from "@/server/session";
import { connection } from "next/server";
import { findGameHref } from "@/lib/suche-einstieg";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { seitenMeta } from "@/lib/seiten-meta";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });

export async function generateMetadata(): Promise<Metadata> {
  await connection(); // Laufzeit, nicht Build: TURNIER_ONLY steht erst beim Start fest
  const { title, description } = seitenMeta(await getLocale());
  return {
    title: { default: title, template: "%s · Socaz" },
    description,
    applicationName: "Socaz",
    icons: {
      icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
    },
    appleWebApp: { capable: true, title: "Socaz", statusBarStyle: "black-translucent" },
  };
}

// Alle Seiten lesen die Sitzung zur Anfragezeit; Instant-Navigation-Validierung bewusst aus.
export const instant = false;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0f1914" },
    { media: "(prefers-color-scheme: light)", color: "#dde5e0" },
  ],
  width: "device-width",
  initialScale: 1,
};

async function MobileNav() {
  const [user, { locale, t }] = await Promise.all([getCurrentUser(), getT()]);
  return (
    <>
      <HtmlLang locale={locale} />
      <BottomNav signedIn={Boolean(user)} nurTurnier={gesperrtFuerNutzer(user)} findHref={findGameHref(await sucheAssistentAn(), Boolean(user))} labels={{ teams: t("footer.teams"), help: t("footer.help"),  teamGame: t("nav.teamGameBar"), privateGame: t("nav.privateGameBar"), tournaments: t("nav.tournamentsBar"), profile: t("nav.profile"), findGame: t("nav.findGame"), main: t("nav.main") }} />
    </>
  );
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Look-Hinweis (src/lib/look-hinweis.ts): bei eingeschaltetem Look setzt der Server das Attribut schon im ersten HTML (kurz gecachter Schalter, nichts im Browser gespeichert)
  const lookHinweis = await lookHinweisAn();
  return (
    <html lang="de" className={`${outfit.variable} ${jakarta.variable}`} suppressHydrationWarning {...(lookHinweis ? { [LOOK_HINWEIS_ATTRIBUT]: "" } : {})}>
      <head>
        {/* statische Regel (nur mit gesetztem Attribut wirksam); ohne Hinweis bleibt alles unverändert */}
        <style dangerouslySetInnerHTML={{ __html: LOOK_HINWEIS_STIL }} />
      </head>
      <body className="min-h-dvh">
        <Suspense fallback={null}>
          <LadenStil />
        </Suspense>
        <Suspense fallback={null}>
          <StagingBanner />
        </Suspense>
        <Suspense fallback={<div className="h-14" />}>
          <Header />
        </Suspense>
        <Suspense fallback={<p data-laedt className="mx-auto max-w-3xl p-6 text-muted">Lädt…</p>}>
          <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-6 pt-4 sm:px-6">
            {children}
            {/* nach dem Inhalt, im Fluss: der Hinweis verdeckt keine Hauptaktion und schiebt oben nichts weg (Backlog 378) */}
            <Suspense fallback={null}>
              <InstallHintMitStand />
            </Suspense>
          </main>
        </Suspense>
        <Suspense fallback={null}>
          <Footer />
        </Suspense>
        <Suspense fallback={null}>
          <MobileNav />
        </Suspense>
        <PwaRegister />
      </body>
    </html>
  );
}
