import type { Metadata } from "next";
import { APPLE_NAME_PLATZHALTER } from "@/lib/apple-login";
import { redirect } from "next/navigation";
import { safeInternalPath } from "@/lib/safe-path";
import { completeOnboardingAction } from "@/server/actions";
import { anzeige } from "@/app/app/turniere/neu/anzeige-font";
import { lookAn } from "@/server/look-schalter";
import { einladungKontext } from "@/server/einladung-kontext";
import { requireLoggedIn } from "@/server/session";
import { getLocale } from "@/server/locale";
import { wk } from "@/lib/i18n-willkommen";
import { PlayerOnboarding } from "./PlayerOnboarding";

export async function generateMetadata(): Promise<Metadata> {
  return { title: wk(await getLocale(), "Willkommen") };
}

export default async function WelcomePage({ searchParams }: PageProps<"/willkommen">) {
  const params = await searchParams;
  const next = safeInternalPath(params.next); // vor dem Zugangsschutz lesen: ohne Sitzung führt die Anmeldung zum Ziel zurück
  const user = await requireLoggedIn(next);
  if (user.onboardedAt) redirect(next);
  // Führt das Ziel schon auf eine Einladung (Link oder Absicht), entfällt im Schritt „Dein Start“ die Einstiegsweiche (die Rolle ist bekannt)
  const hatEinladung = /^\/einladung\/[A-Za-z0-9_-]{22}\/?$/.test(next);
  const einladungTeam = (hatEinladung ? (await einladungKontext(next))?.teamName : null) ?? ""; // nur Teamname eines gültigen Links (wie die Anmeldeseite), nie ein Fehler

  const locale = await getLocale();

  // Neuer Look (Schalter look_start_enabled, Standard AUS): der Assistent im Fokus-Layout (dunkel, ohne Kopf und Navigation), gleiche Schritte und Aktion
  if (await lookAn()) return <PlayerOnboarding defaultName={user.appleId !== null && user.name === APPLE_NAME_PLATZHALTER ? "" : user.name} next={next} userId={user.id} abschlussAction={completeOnboardingAction} hatEinladung={hatEinladung} einladungTeam={einladungTeam} locale={locale} look klasse={`${anzeige.variable} ak-willkommen`} />;

  return (
    <section className="mx-auto mt-6 max-w-md space-y-4" data-willkommen="">
      <h1 className="text-2xl font-bold">{wk(locale, "Willkommen bei Socaz")}</h1>
      <p className="text-muted">{wk(locale, "Noch ein paar Angaben, dann kannst du loslegen.")}</p>
      <PlayerOnboarding defaultName={user.appleId !== null && user.name === APPLE_NAME_PLATZHALTER ? "" : user.name} next={next} userId={user.id} abschlussAction={completeOnboardingAction} hatEinladung={hatEinladung} einladungTeam={einladungTeam} locale={locale} />
    </section>
  );
}
