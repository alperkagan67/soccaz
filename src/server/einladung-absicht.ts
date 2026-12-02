import { cookies } from "next/headers";
import { ABSICHT_COOKIE, absichtGueltig } from "@/lib/einladung-absicht";

/** Schlüssel des Absichts-Cookies: die vorhandene Auth-Variable (nur der Name steht im Code); fehlt sie, gilt keine Absicht (fail closed, der Knopf bleibt). */
export const absichtSchluessel = (): string | undefined => process.env.AUTH_SECRET;

/** Nur lesen (für die Einladungsseite): Hat diese Person den Beitritt zu DIESEM Token selbst begonnen? Schreibt nichts, verbraucht nichts. */
export async function einladungAbsichtVorhanden(token: string): Promise<boolean> {
  const wert = (await cookies()).get(ABSICHT_COOKIE)?.value;
  return absichtGueltig(wert, token, Date.now(), absichtSchluessel());
}
