// Datum in drei Teilen (Tag, Monat, Jahr) für das Geburtsdatum im Willkommen (Backlog 347, Entscheid: drei Felder statt nativem Datumsfeld).
// Reine Funktionen ohne Browserbezug: Verteilen eingefügter Texte (streng), Zusammensetzen des ISO-Strings "JJJJ-MM-TT" für die UNVERÄNDERTE Prüfung am Server,
// Klartext-Fehler je Feld, Datum in Worten und der Unter-16-Hinweis nach derselben Regel wie der Server (`isOldEnough`).
import { isOldEnough } from "@/lib/age";
import { MIN_BIRTH_YEAR } from "@/lib/player-onboarding";

export type Teile = { tag: string; monat: string; jahr: string };
export type TeilFeld = keyof Teile;

export const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"] as const;

/** Nur Ziffern (alles andere fällt weg). */
export const ziffern = (text: string) => text.replace(/\D/g, "");

const NUR_ERLAUBTE_ZEICHEN = /^[0-9.\-\s]+$/;

/**
 * Verteilt einen eingefügten oder in EIN Feld getippten Text auf die drei Teile, aber nur bei klar erkennbaren Formaten: "TT.MM.JJJJ" (auch mit Bindestrich oder Leerzeichen,
 * ein- oder zweistellig), "JJJJ-MM-TT" und acht Ziffern "TTMMJJJJ". Jede andere Eingabe (Buchstaben, andere Zeichen, falsche Längen) gibt `null`: dann gilt die normale Einzeleingabe.
 * Es wird nichts ausgewertet oder ausgeführt, nur Ziffern werden mit festen Mustern gelesen.
 */
export function verteileDatum(text: string): Teile | null {
  if (typeof text !== "string" || text.length === 0 || text.length > 40 || !NUR_ERLAUBTE_ZEICHEN.test(text)) return null;
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t); // ISO: so füllt der Test-Helfer und so schreiben Browser ein Datum
  if (m) return { tag: m[3], monat: m[2], jahr: m[1] };
  m = /^(\d{1,2})[.\- ]+(\d{1,2})[.\- ]+(\d{4})$/.exec(t);
  if (m) return { tag: m[1], monat: m[2], jahr: m[3] };
  m = /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (m) return { tag: m[1], monat: m[2], jahr: m[3] };
  return null;
}

const zweistellig = (n: string) => n.padStart(2, "0");

/** Teile aus einem ISO-String "JJJJ-MM-TT" (leer, wenn der Wert nicht so aussieht). */
export function teileAusIso(iso: string): Teile {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? { tag: m[3], monat: m[2], jahr: m[1] } : { tag: "", monat: "", jahr: "" };
}

/** ISO-String für die Prüfung am Server; leer, solange ein Teil fehlt oder das Jahr nicht vierstellig ist. Die Gültigkeit prüft der Server (und `pruefeTeile` vorab für Klartext). */
export function isoAusTeilen(t: Teile): string {
  if (t.tag === "" || t.monat === "" || !/^\d{4}$/.test(t.jahr)) return "";
  return `${t.jahr}-${zweistellig(t.monat)}-${zweistellig(t.tag)}`;
}

export type TeileFehler = { feld: TeilFeld; text: string };

/** Klartext-Fehler und das Feld, das den Fokus bekommt; `null` = das Datum ist ein echtes Kalenderdatum, ab 1900 und nicht in der Zukunft (wie `birthDateError`). */
export function pruefeTeile(t: Teile, heute: Date = new Date()): TeileFehler | null {
  if (t.tag === "" && t.monat === "" && t.jahr === "") return { feld: "tag", text: "Bitte gib dein Geburtsdatum an." };
  if (t.tag === "") return { feld: "tag", text: "Bitte gib den Tag an." };
  if (t.monat === "") return { feld: "monat", text: "Bitte gib den Monat an." };
  if (t.jahr === "") return { feld: "jahr", text: "Bitte gib das Jahr an." };
  const [tag, monat, jahr] = [Number(t.tag), Number(t.monat), Number(t.jahr)];
  if (!(tag >= 1 && tag <= 31)) return { feld: "tag", text: "Der Tag liegt zwischen 1 und 31." };
  if (!(monat >= 1 && monat <= 12)) return { feld: "monat", text: "Der Monat liegt zwischen 1 und 12." };
  if (!/^\d{4}$/.test(t.jahr)) return { feld: "jahr", text: "Das Jahr hat vier Ziffern, zum Beispiel 1995." };
  if (jahr < MIN_BIRTH_YEAR) return { feld: "jahr", text: `Bitte gib ein Jahr ab ${MIN_BIRTH_YEAR} an.` };
  const datum = new Date(Date.UTC(jahr, monat - 1, tag));
  if (datum.getUTCFullYear() !== jahr || datum.getUTCMonth() !== monat - 1 || datum.getUTCDate() !== tag) return { feld: "tag", text: "Dieses Datum gibt es nicht (zum Beispiel den 31. Februar)." };
  const grenze = Date.UTC(heute.getUTCFullYear(), heute.getUTCMonth(), heute.getUTCDate());
  if (datum.getTime() > grenze) return { feld: "jahr", text: "Das Datum liegt in der Zukunft." };
  return null;
}

function alsDatum(t: Teile, heute: Date): Date | null {
  return pruefeTeile(t, heute) === null ? new Date(Date.UTC(Number(t.jahr), Number(t.monat) - 1, Number(t.tag))) : null;
}

/** "5. Mai 1995" für ein gültiges Datum, sonst `null`. Ohne Alter. */
export function datumInWorten(t: Teile, heute: Date = new Date()): string | null {
  const d = alsDatum(t, heute);
  return d ? `${d.getUTCDate()}. ${MONATE[d.getUTCMonth()]} ${d.getUTCFullYear()}` : null;
}

/** Gilt für das (gültige) Datum die Altersgrenze des Servers nicht? Dann folgt beim Abschluss die Ablehnung; der Hinweis kommt vorher. */
export function unterSechzehn(t: Teile, heute: Date = new Date()): boolean {
  const d = alsDatum(t, heute);
  return d !== null && !isOldEnough(d, heute);
}
