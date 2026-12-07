import { cookies } from "next/headers";
import { signOut } from "@/auth";
import { ABSICHT_COOKIE, ABSICHT_PFAD } from "@/lib/einladung-absicht";

/**
 * Die EINE Stelle, die abmeldet (Menü, Konto löschen, unter 16): löscht zuerst das Einladungs-Absichtscookie (`ABSICHT_COOKIE`, Pfad `ABSICHT_PFAD` aus der Bibliothek),
 * denn auf einem geteilten Gerät darf die Absicht der abgemeldeten Person nicht für die nächste gelten. Danach läuft signOut IMMER (finally): ein Fehler beim Cookie
 * verhindert die Abmeldung nie. signOut leitet weiter und wirft dabei; die Ausnahme läuft durch. Niemand sonst ruft signOut direkt auf (Wächtertest `abmelden-cookie`).
 */
export async function abmelden(redirectTo: string): Promise<void> {
  try {
    (await cookies()).delete({ name: ABSICHT_COOKIE, path: ABSICHT_PFAD });
  } finally {
    await signOut({ redirectTo });
  }
}
