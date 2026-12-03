// Spieler-Onboarding "Willkommen" (Vertrag 013 Version 3, Abschnitt 4 Punkt 2, AC-26): die EINE Quelle der Schritte, Feldnamen und Prüfungen. Reine Funktionen ohne React und ohne Datenbank:
// die Oberfläche (Assistent, PR 2) und die Server-Aktion `completeOnboardingAction` benutzen dieselben Funktionen, der Server prüft also nie nur, was der Client schon geprüft hat, und die
// Fehlertexte sind gleich. Texte und Listen kommen aus `onboardingSchema` (src/lib/validation.ts), dort bleibt die Quelle der Feldregeln. Alle Werte kommen als Text (Formular).
import { istVolljaehrig } from "./age";
import { safeInternalPath } from "./safe-path";
import { CITIES, POSITIONS, onboardingSchema } from "./validation";
import type { Fehler, SchrittInfo, Werte } from "./assistent";

// Version im Schlüssel: Entwürfe aus dem früheren Ablauf (fünf Schritte, Schrittkennung "position"/"zusammenfassung") werden nicht mehr geladen, sondern verworfen.
export const PLAYER_ONBOARDING_ID = "spieler-onboarding-v2";

// Paket 4c (Willkommen entlasten): vier Schritte. Du (Name, Stadt) -> Alter (vor der Auswahl: unter 18 entfällt die Profilfrage) -> Dein Start (Position, Profil für Gäste ab 18, Einstieg ohne Einladungslink)
// -> Los geht's (Kurzzeile und Zustimmung). Die Zusammenfassung entfällt.
export type PlayerStepId = "spieler" | "alter" | "start" | "abschluss";

/** Einstieg neuer Nutzer ohne Einladungslink (Oberfläche, wird NICHT am Nutzer gespeichert: steuert nur den Folgeweg nach dem Willkommen). */
export const ROLLEN = ["eingeladen", "captain", "umschauen"] as const;
export type Rolle = (typeof ROLLEN)[number];
export const ROLLE_FEHLER = "Bitte wähle, wie du starten möchtest.";
export const EINLADUNGSLINK_FEHLER = "Bitte füge deinen Einladungslink ein und prüfe ihn, oder wähle eine andere Möglichkeit.";

/**
 * Schritte und ihre Felder. `nichtSpeichern`: das Geburtsdatum (personenbezogen, wird nie gespeichert), die Zustimmung (wird jedes Mal neu gegeben) und das Rücksprungziel `next`
 * (kommt aus der URL; ein alter Entwurfswert dürfte die aktuelle URL nicht überschreiben) kommen NIE in den Entwurf im Browser (sessionStorage, Klartext). Die Namen der Felder sind
 * zugleich die Namen im FormData der Server-Aktion und die Schlüssel der Feldfehler.
 */
export const PLAYER_ONBOARDING_STEPS: readonly (SchrittInfo & { id: PlayerStepId })[] = [
  { id: "spieler", felder: ["name", "city"] },
  { id: "alter", felder: ["birthDate"], nichtSpeichern: ["birthDate"] },
  { id: "start", felder: ["position", "gastProfil"] }, // Rolle und Einladungslink sind reine Oberfläche (kein Feld am Server)
  { id: "abschluss", felder: ["terms", "next"], nichtSpeichern: ["terms", "next", "nextBasis", "einladungToken"] },
];

export const MIN_BIRTH_YEAR = 1900;
export const BIRTH_DATE_MISSING = "Bitte gib dein Geburtsdatum an.";
/**
 * Feldname der Wahl "Profil für Gäste (ohne Anmeldung) sichtbar" (Entscheid t2q, Variante B). Die Wahl gehört in den Schritt, den die Oberfläche dafür vorsieht (Paket 4c: Schritt "Dein Start"): dessen `felder` nennen
 * GAST_PROFIL_FELD und dessen `pruefe` ruft `validateGastProfil`. Die Regeln stehen hier und am Server (parsePlayerOnboarding, EINE Quelle): ab 18 Pflichtwahl "ja" oder "nein", nichts vorausgewählt; unter 18 gibt es
 * keine Wahl und ein gesendeter Wert wird ignoriert (Gäste-Sichtbarkeit fest aus). Das Alter wird nie gespeichert.
 */
export const GAST_PROFIL_FELD = "gastProfil";
export const GAST_PROFIL_FEHLER = "Bitte wähle, ob dein Profil auch für Gäste (ohne Anmeldung) sichtbar sein soll.";
export const BIRTH_DATE_INVALID = "Bitte gib ein gültiges Geburtsdatum an (nicht in der Zukunft).";

/**
 * Geburtsdatum "JJJJ-MM-TT": ein echtes Kalenderdatum, ab 1900, nicht in der Zukunft (UTC-Tag von heute, GENAU wie die Altersprüfung `isOldEnough`; eine Toleranz für Zeitzonen würde morgen als gültig durchlassen und dann das Konto löschen). Vorher nahm das Schema jedes parsbare Datum,
 * auch eines in der Zukunft; das ergab ein Alter unter 16 und LÖSCHTE das Konto. Ein Tippfehler soll kein Konto löschen: er wird als Feldfehler gemeldet.
 */
export function birthDateError(value: string, today: Date = new Date()): string | undefined {
  const text = value.trim();
  if (text === "") return BIRTH_DATE_MISSING;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return BIRTH_DATE_INVALID;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return BIRTH_DATE_INVALID; // 31.02. und ähnliches
  if (y < MIN_BIRTH_YEAR) return BIRTH_DATE_INVALID;
  const limit = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (date.getTime() > limit) return BIRTH_DATE_INVALID;
  return undefined;
}

const text = (w: Werte, k: string) => (w[k] ?? "").trim();

/** Prüfung nur der Gäste-Wahl für den Schritt, der sie anbietet (`pruefe`): leer = in Ordnung; ab 18 Pflicht, darunter nie ein Fehler. */
export function validateGastProfil(w: Werte, today: Date = new Date()): Fehler {
  const e = allErrors(w, today);
  return e.gastProfil ? { gastProfil: e.gastProfil } : {};
}

/** Alle Fehler je Feldname (Schema des Bestands plus Prüfung des Geburtsdatums). */
function allErrors(w: Werte, today: Date): Record<string, string> {
  const errors: Record<string, string> = {};
  const parsed = onboardingSchema.safeParse({ name: w.name ?? "", city: w.city ?? "", position: w.position ?? "", birthDate: w.birthDate ?? "", terms: w.terms ?? "" });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!errors[key]) errors[key] = issue.message;
    }
  }
  const birth = birthDateError(w.birthDate ?? "", today);
  if (birth) errors.birthDate = birth; // die strengere Prüfung gilt (Schema erkennt nur "nicht parsbar")
  // Wahl "Profil für Gäste sichtbar": Pflicht NUR ab 18 und nie vorausgewählt; darunter wird ein gesendeter Wert ignoriert (keine Wahl)
  if (!birth && istVolljaehrig(w.birthDate, today) && !["ja", "nein"].includes(text(w, "gastProfil"))) errors.gastProfil = GAST_PROFIL_FEHLER;
  return errors;
}

/** Prüfung EINES Schritts (Weiter): nur die Felder dieses Schritts. Leer = in Ordnung. */
export function validatePlayerStep(step: PlayerStepId, w: Werte, today: Date = new Date()): Fehler {
  const felder = PLAYER_ONBOARDING_STEPS.find((s) => s.id === step)?.felder ?? [];
  const all = allErrors(w, today);
  return Object.fromEntries(Object.entries(all).filter(([k]) => felder.includes(k)));
}

/** Prüfung ALLER Schritte (Abschluss und Server). */
export function validatePlayerAll(w: Werte, today: Date = new Date()): Fehler {
  return allErrors(w, today);
}

export type PlayerOnboardingInput = {
  name: string;
  city: (typeof CITIES)[number];
  position: (typeof POSITIONS)[number];
  /** "JJJJ-MM-TT", nur zur Altersprüfung; wird NIE gespeichert. */
  birthDate: string;
  /** Interner Rücksprungpfad (`safeInternalPath`), sonst "/app". */
  next: string;
  /** Profil für Gäste sichtbar: nur wahr, wenn die Person mindestens 18 ist UND ausdrücklich "ja" gewählt hat; unter 18 immer falsch (die Wahl wird ignoriert). Das Alter selbst wird nie gespeichert. */
  gastSichtbar: boolean;
};

/** Prüft alles und liefert das Eingabeobjekt. Der Server ruft NUR diese Funktion auf (keine eigene Feldprüfung in der Aktion). */
export function parsePlayerOnboarding(w: Werte, today: Date = new Date()): { ok: true; input: PlayerOnboardingInput } | { ok: false; errors: Fehler } {
  const errors = allErrors(w, today);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: {
      name: text(w, "name"),
      city: text(w, "city") as PlayerOnboardingInput["city"],
      position: text(w, "position") as PlayerOnboardingInput["position"],
      birthDate: text(w, "birthDate"),
      next: safeInternalPath(w.next),
      gastSichtbar: istVolljaehrig(w.birthDate, today) && text(w, "gastProfil") === "ja",
    },
  };
}

/** Wert der bekannten Felder aus `FormData` (Server-Aktion): Text, nie etwas anderes (Dateien, fehlende und fremde Felder fallen weg). */
export function playerWerteAusFormData(fd: FormData): Werte {
  const out: Record<string, string> = {};
  for (const s of PLAYER_ONBOARDING_STEPS) {
    for (const k of s.felder) {
      const v = fd.get(k);
      out[k] = typeof v === "string" ? v : "";
    }
  }
  const gast = fd.get(GAST_PROFIL_FELD); // die Wahl kommt aus dem Schritt der Oberfläche (Paket 4c), ist hier aber immer Teil der Werte
  out[GAST_PROFIL_FELD] = typeof gast === "string" ? gast : "";
  return out;
}

/** Backlog 366: Kommt jemand vom Weg „Turnier anlegen“ ins Willkommen? Dann sagt der erste Schritt, dass es danach dorthin zurückgeht. */
export const zielTurnierAnlegen = (ziel: string | undefined): boolean => /^\/app\/turniere\/neu(?:[/?#]|$)/.test(ziel ?? "");
