// Absichts-Cookie für den Einladungslink (Anwaltspaket Team-Pflicht, Entscheid t2q): Wer auf "Anmelden und beitreten" klickt (oder einen Einladungslink im Willkommen
// einfügt), setzt selbst die Absicht, DIESEM Team beizutreten. Nach Anmeldung und Willkommen löst eine Server-Aktion (POST) den Beitritt aus, ohne zweiten Klick.
// Ein fremder Aufruf des Links hat kein Cookie und behält den Knopf: kein Beitritt im GET, kein Beitritt ohne eigene Absicht.
// Rein (keine Next-Importe): Parser, Signatur und Prüfung; Zeit und Schlüssel kommen von außen (unit-testbar).
import { createHmac, timingSafeEqual } from "node:crypto";

export const ABSICHT_COOKIE = "socaz_einladung";
export const ABSICHT_LAUFZEIT_S = 30 * 60;
/**
 * Pfad des Cookies: "/". Ein enger Pfad ("/einladung") reicht nicht: Das Willkommen schließt mit einer Server-Aktion ab (POST /willkommen) und leitet dann auf die Einladung weiter;
 * Next rendert das Weiterleitungsziel INNERHALB dieser POST-Anfrage, und die sendet das Cookie wegen des Pfades nicht mit, die Einladungsseite sähe keine Absicht (Befund w1, Erstnutzer 4c).
 * Das Risiko des größeren Umfangs ist klein: das Cookie ist httpOnly, signiert, an EINEN Token gebunden, 30 Minuten gültig und wird einmal verbraucht.
 */
export const ABSICHT_PFAD = "/";
/** Einladungs-Token: 16 Zufallsbytes als base64url (`createInvite`, src/server/teams.ts). */
export const TOKEN_MUSTER = /^[A-Za-z0-9_-]{22}$/;
const MAX_TEXT = 600;
const KENNUNG = "einladung-absicht.v1";
const MIN_SCHLUESSEL = 16;

/** Token aus einem eingefügten Einladungslink (`https://…/einladung/<token>`, auch relativ) oder einem nackten Token; sonst null. Streng, kein Abruf des Links. */
export function tokenAusText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (t.length === 0 || t.length > MAX_TEXT) return null;
  if (/[\u0000-\u001f\u007f\s]/.test(t)) return null; // Steuerzeichen und Leerraum mitten im Text: kein Link
  if (TOKEN_MUSTER.test(t)) return t;
  let pfad: string;
  try {
    if (t.startsWith("/")) {
      if (t.startsWith("//")) return null;
      pfad = new URL(t, "https://beispiel.invalid").pathname;
    } else {
      const u = new URL(t);
      if (u.protocol !== "https:" && u.protocol !== "http:") return null;
      pfad = u.pathname;
    }
  } catch {
    return null;
  }
  const m = /^\/einladung\/([A-Za-z0-9_-]{22})\/?$/.exec(pfad);
  return m ? m[1] : null;
}

function signatur(token: string, ablaufMs: number, schluessel: string): string {
  return createHmac("sha256", schluessel).update(`${KENNUNG}|${token}|${ablaufMs}`).digest("base64url");
}

/** Wert des Cookies `<token>.<ablauf-ms>.<hmac>`; null, wenn der Schlüssel fehlt oder zu kurz ist (fail closed) oder der Token nicht passt. */
export function absichtWert(token: string, jetztMs: number, schluessel: string | undefined): string | null {
  if (!schluessel || schluessel.length < MIN_SCHLUESSEL || !TOKEN_MUSTER.test(token)) return null;
  const ablauf = jetztMs + ABSICHT_LAUFZEIT_S * 1000;
  return `${token}.${ablauf}.${signatur(token, ablauf, schluessel)}`;
}

/** Gilt das Cookie für genau diesen Token, ist es unverändert und noch nicht abgelaufen? Zeitkonstanter Vergleich; ohne Schlüssel immer false. */
export function absichtGueltig(wert: string | undefined, token: string, jetztMs: number, schluessel: string | undefined): boolean {
  if (!wert || !schluessel || schluessel.length < MIN_SCHLUESSEL || !TOKEN_MUSTER.test(token)) return false;
  const teile = wert.split(".");
  if (teile.length !== 3) return false;
  const [t, ablaufText, sig] = teile;
  if (t !== token || !/^\d{1,16}$/.test(ablaufText)) return false;
  const ablauf = Number(ablaufText);
  if (!Number.isSafeInteger(ablauf) || ablauf < jetztMs || ablauf > jetztMs + ABSICHT_LAUFZEIT_S * 1000 + 5_000) return false; // abgelaufen oder zu weit in der Zukunft
  const soll = Buffer.from(signatur(token, ablauf, schluessel));
  const ist = Buffer.from(sig);
  return ist.length === soll.length && timingSafeEqual(ist, soll);
}
