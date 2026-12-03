export const MIN_AGE = 16;
/** Volljährigkeit: ab hier darf die Person selbst wählen, ob ihr Profil für Gäste sichtbar ist (Entscheid t2q); darunter ist die Gäste-Sichtbarkeit bei der Anmeldung fest aus, ohne Wahl. */
export const ADULT_AGE = 18;

/** Alter in vollen Jahren zum Stichtag. */
export function ageOn(birthDate: Date, today: Date = new Date()): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const hadBirthday =
    today.getUTCMonth() > birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() >= birthDate.getUTCDate());
  if (!hadBirthday) age -= 1;
  return age;
}

export function isOldEnough(birthDate: Date, today: Date = new Date()): boolean {
  return ageOn(birthDate, today) >= MIN_AGE;
}

/**
 * Ist die Person laut Geburtsdatum "JJJJ-MM-TT" mindestens 18? Reine Funktion, dieselbe in Oberfläche und Server (Willkommen). Ungültig oder leer = nein (fail closed).
 * Das Geburtsdatum selbst wird nie gespeichert.
 */
export function istVolljaehrig(iso: string | undefined | null, today: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return false;
  if (date.getTime() > Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) return false;
  return ageOn(date, today) >= ADULT_AGE;
}
