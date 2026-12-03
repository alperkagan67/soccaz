"use server";

// Einladung mit Absicht (Anwaltspaket Team-Pflicht): Server-Aktionen (POST). Beitritt nur hier, nie beim Aufruf einer Seite (kein GET-Schreibweg).
// Das Cookie sagt nur: DIESE Person hat den Beitritt zu DIESEM Token selbst begonnen. Es ersetzt weder Anmeldung noch Willkommen.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ABSICHT_COOKIE, ABSICHT_LAUFZEIT_S, ABSICHT_PFAD, TOKEN_MUSTER, absichtGueltig, absichtWert, tokenAusText } from "@/lib/einladung-absicht";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { absichtSchluessel } from "./einladung-absicht";
import { zuVieleEinladungsVersuche } from "./einladung-limit";
import { requireLoggedIn, requireUser } from "./session";
import { DomainError, getInvitePreview, joinWithInvite } from "./teams";

export type EinladungslinkErgebnis = { ok: true; token: string; teamName: string; city: string; members: number } | { ok?: undefined; error: string };
export type BeitrittErgebnis = { ok: true; teamSlug: string; teamName: string; schonMitglied: boolean } | { ok?: undefined; error: string };

const text = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(DEFAULT_LOCALE, key, vars);

async function absichtSetzen(token: string) {
  const wert = absichtWert(token, Date.now(), absichtSchluessel());
  if (!wert) return; // ohne Schlüssel keine Absicht: der Knopf "Team beitreten" bleibt der Weg
  (await cookies()).set(ABSICHT_COOKIE, wert, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: ABSICHT_PFAD, maxAge: ABSICHT_LAUFZEIT_S });
}

async function absichtVerbrauchen() {
  (await cookies()).delete({ name: ABSICHT_COOKIE, path: ABSICHT_PFAD });
}

/** Knopf "Anmelden und beitreten" (bind(null, token)): merkt die Absicht und leitet zur Anmeldung weiter; danach geht es über das Willkommen zurück zur Einladung. */
export async function anmeldenMitEinladungAction(token: string): Promise<void> {
  if (!TOKEN_MUSTER.test(token)) redirect("/");
  await absichtSetzen(token);
  redirect(`/anmelden?next=${encodeURIComponent(`/einladung/${token}`)}`);
}

/** Willkommen, "Ich wurde eingeladen" ohne Link: prüft einen eingefügten Link oder ein Token und merkt die Absicht. Tritt NICHT bei. */
export async function einladungslinkEinfuegenAction(_prev: EinladungslinkErgebnis | null, formData: FormData): Promise<EinladungslinkErgebnis> {
  const user = await requireLoggedIn();
  if (zuVieleEinladungsVersuche(user.id)) return { error: text("team.einladung.zuViele") }; // vor dem Nachschlagen: kein Orakel
  const token = tokenAusText(formData.get("text"));
  if (!token) return { error: text("team.einladung.ungueltig") };
  const vorschau = await getInvitePreview(token);
  if (vorschau.status !== "valid") return { error: text("team.einladung.ungueltig") }; // ungültig, abgelaufen und aufgelöst: dieselbe Meldung
  await absichtSetzen(token);
  return { ok: true, token, teamName: vorschau.team.teamName, city: vorschau.team.city, members: vorschau.members };
}

/** Auto-Beitritt auf der Einladungsseite: nur mit angemeldetem, eingerichtetem Konto UND gültiger, zu diesem Token passender Absicht; die Absicht gilt einmal. */
export async function beitretenMitAbsichtAction(token: string): Promise<BeitrittErgebnis> {
  const user = await requireUser(`/einladung/${token}`); // nicht angemeldet oder nicht eingerichtet: Weiterleitung wie auf der Seite
  const wert = (await cookies()).get(ABSICHT_COOKIE)?.value;
  const gueltig = TOKEN_MUSTER.test(token) && absichtGueltig(wert, token, Date.now(), absichtSchluessel());
  if (wert) await absichtVerbrauchen(); // einmalig: auch bei Fehlschlag und bei fremdem Token verbraucht (kein Replay)
  if (!gueltig) return { error: text("team.einladung.keineAbsicht") };
  // Backlog 420: das Cookie belegt keine geprüfte Einladung (anmeldenMitEinladungAction setzt es für jeden formgerechten Token ohne Nachschlagen), deshalb zählt auch dieser Weg
  if (zuVieleEinladungsVersuche(user.id)) return { error: text("team.einladung.zuViele") };
  const vorschau = await getInvitePreview(token);
  if (vorschau.status !== "valid") return { error: text("team.einladung.ungueltig") }; // ungültig, abgelaufen, aufgelöst: identisch
  try {
    const r = await joinWithInvite(user.id, token);
    return { ok: true, teamSlug: r.teamSlug, teamName: vorschau.team.teamName, schonMitglied: r.alreadyMember };
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message }; // z. B. "Dieses Team ist voll."
    throw e;
  }
}
