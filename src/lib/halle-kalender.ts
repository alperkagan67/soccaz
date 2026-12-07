import { parseBerlinLocal } from "./time";

// Formular der Hallenseite "Öffnungszeiten und Sperrzeiten" (Vertrag 011 AC-12): Eingaben lesen und prüfen, bevor der Server angerufen wird. Der Server prüft alles noch einmal selbst.

export const WOCHENTAGE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;
export const STANDARD_VON = "16:00";
export const STANDARD_BIS = "22:00";

/** Backlog 353: die Vorbelegung ist ein Vorschlag, kein Wissen über die Halle. Der Hinweis steht bei jedem Tag, dessen Zeiten genau der Vorbelegung entsprechen. */
export const VORSCHLAG_HINWEIS = "Das ist ein Vorschlag (16:00 bis 22:00). Bitte stelle die Zeiten so ein, wie deine Halle wirklich geöffnet hat.";
export const istVorschlag = (von: string, bis: string): boolean => von === STANDARD_VON && bis === STANDARD_BIS;

type Zeile = { weekday: number; opensMin: number; closesMin: number };
type Fehler = Record<string, string>;
type Lesen = { get(name: string): FormDataEntryValue | null };

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

/** Sperrzeit für Anzeige und Rückfrage MIT Jahr: "Mo., 21.12.2026, 21:04 Uhr" (Berliner Zeit). */
export const alsSperrzeit = (d: Date, locale: "de" | "en" = "de"): string =>
  locale === "en"
    ? d.toLocaleString("en-GB", { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") // "Mon 21 Dec 2026, 21:04"
    : `${d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} Uhr`;

/** Komfort-Taste: die Zeiten von Montag auf Dienstag bis Freitag übernehmen. Der Text sagt vorher, dass vorhandene Zeiten von Dienstag bis Freitag ersetzt werden. */
export const WERKTAGE_TASTE = "Montagszeiten auf Dienstag bis Freitag übernehmen";
export const WERKTAGE_HINWEIS = "Ersetzt die Zeiten von Dienstag bis Freitag. Samstag und Sonntag bleiben, wie sie sind.";
export const werktageUebernommen = (von: string, bis: string, danach: string): string => `Dienstag bis Freitag haben jetzt die Zeiten von Montag (${von} bis ${bis}). ${danach}`;

/** Die Zeiten von Montag, wenn Montag geöffnet ist und Von und Bis zusammen einen gültigen Zeitraum ergeben ("bis 00:00" heißt Mitternacht); sonst null (dann gibt es nichts zu übernehmen). */
export function montagZeiten(offen: boolean, von: string, bis: string): { von: string; bis: string } | null {
  if (!offen) return null;
  const r = parseOeffnungszeiten({ get: (n: string) => (n === "open-1" ? "on" : n === "von-1" ? von : n === "bis-1" ? bis : null) });
  return r.ok && r.zeiten.length === 1 ? { von, bis } : null;
}

export const alsUhrzeit = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
/** Für die Anzeige: 1440 heißt 24:00 Uhr. */
export const alsAnzeige = (min: number) => (min >= 1440 ? "24:00" : alsUhrzeit(min));

function minuten(wert: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(wert);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

/** Je Wochentag: Haken "geöffnet" (open-1 bis open-7) plus von-N und bis-N. "bis 00:00" heißt bis Mitternacht. Kein Haken = geschlossen; kein Tag geöffnet = Zeiten auf Anfrage. */
export function parseOeffnungszeiten(form: Lesen): { ok: true; zeiten: Zeile[] } | { ok: false; errors: Fehler } {
  const zeiten: Zeile[] = [];
  const errors: Fehler = {};
  for (let tag = 1; tag <= 7; tag++) {
    if (!form.get(`open-${tag}`)) continue;
    const von = minuten(text(form.get(`von-${tag}`)));
    let bis = minuten(text(form.get(`bis-${tag}`)));
    if (von === null) errors[`von-${tag}`] = "Bitte gib eine Uhrzeit an.";
    if (bis === null) errors[`bis-${tag}`] = "Bitte gib eine Uhrzeit an.";
    if (von === null || bis === null) continue;
    if (bis === 0 && von > 0) bis = 1440;
    if (bis <= von) errors[`bis-${tag}`] = "Die Halle muss nach dem Öffnen schließen.";
    else zeiten.push({ weekday: tag, opensMin: von, closesMin: bis });
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, zeiten };
}

/** Sperrzeit: von und bis als Berliner Ortszeit ("2027-03-15T18:00", Feld datetime-local). */
export function parseSperre(form: Lesen): { ok: true; von: Date; bis: Date } | { ok: false; errors: Fehler } {
  const errors: Fehler = {};
  const von = parseBerlinLocal(text(form.get("von")));
  const bis = parseBerlinLocal(text(form.get("bis")));
  if (!von) errors.von = "Bitte gib Datum und Uhrzeit an.";
  if (!bis) errors.bis = "Bitte gib Datum und Uhrzeit an.";
  if (von && bis && bis <= von) errors.bis = "Das Ende muss nach dem Beginn liegen.";
  return Object.keys(errors).length || !von || !bis ? { ok: false, errors } : { ok: true, von, bis };
}
