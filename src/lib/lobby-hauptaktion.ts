// Feste Aktionsleiste der Lobby am Handy (Nachfolger Backlog 546): EINE Funktion entscheidet, ob es eine Leiste gibt, was darauf steht und wohin sie führt.
// Die Leiste sendet NIE selbst ab: sie führt zum echten Knopf (Häkchen, Betrag und Rechtstext bleiben dort, Button-Lösung). Welche Aktion gilt, sagt allein lobbyStand (src/lib/lobby-stand.ts).
import type { LobbyAktion } from "./lobby-stand";

export type LobbyLeiste = {
  aktion: Exclude<LobbyAktion, null>;
  text: string;
  /** Wohin der Tipp führt: CSS-Selektor innerhalb der Lobbyseite. */
  ziel: string;
  /** Solange eines davon ganz sichtbar ist, gibt es keine Leiste (nie beides). */
  sichtbar: string;
  /** Reine Verweise (Anmelden, Spielseite) sind in der Leiste echte Links; alles andere führt nur hin. */
  alsLink: boolean;
};

/** Der eine Hauptknopf der Seite (AC-30: höchstens einer je Ansicht); „Dein Stand“ im neuen Look hat eine eigene Klasse. */
export const HAUPTKNOPF = ".lk-btn-haupt, .btn-primary";

const TEXTE: Record<Exclude<LobbyAktion, null>, string> = {
  anmelden: "Anmelden",
  annehmen: "Herausforderung annehmen",
  beitreten: "Dem Spiel beitreten",
  ersatz: "Als Einspringer beitreten",
  karte: "Zur Karte",
  freigeben: "Zur Freigabe der Zahlung",
  abstimmen: "Über die Uhrzeit abstimmen",
  vorschlagen: "Uhrzeit vorschlagen",
  bereit: "Bereit machen",
  final: "Zur Bestätigung",
  spielort: "Spielort festlegen",
  spielseite: "Zur Spielseite",
};

/** Keine Hauptaktion (Veto, Halle muss zusagen, Warten, abgesagt) heißt: keine Leiste. */
export function lobbyLeiste(aktion: LobbyAktion): LobbyLeiste | null {
  if (!aktion) return null;
  // Spielort: der Knopf in „Dein Stand“ ist selbst ein Verweis; die Leiste führt gleich zum Feld und bleibt weg, solange einer von beiden zu sehen ist
  const spielort = aktion === "spielort";
  // das Ortsfeld zählt auch allein: rutscht die Überschrift des Abschnitts unter die Kopfzeile, ist das Ziel trotzdem frei zu bedienen
  return { aktion, text: TEXTE[aktion], ziel: spielort ? "#spielort" : HAUPTKNOPF, sichtbar: spielort ? `${HAUPTKNOPF}, #spielort, #spielort select` : HAUPTKNOPF, alsLink: aktion === "anmelden" || aktion === "spielseite" };
}

/** Leiste nur, wenn es GENAU EINEN Hauptknopf gibt (sonst wäre das Ziel geraten) und weder er noch das Ziel ganz zu sehen ist. Hat die Leiste den Fokus, bleibt sie trotz sichtbarem Ziel. */
export function leisteZeigen(hauptknoepfe: number, einesSichtbar: boolean, fokussiert = false): boolean {
  return hauptknoepfe === 1 && (fokussiert || !einesSichtbar);
}

/** Ist das Element zu sehen? checkVisibility erkennt auch eingeklappte Blöcke; Safari kennt es erst ab 17.4 (Next zielt auf 16.4), dort zählen die Maße. */
export function istSichtbar(e: { checkVisibility?: () => boolean; getClientRects: () => { length: number } }): boolean {
  return typeof e.checkVisibility === "function" ? e.checkVisibility() : e.getClientRects().length > 0;
}

/**
 * Um wie viel gescrollt wird, damit Fokus und Knopf zusammen zwischen Kopfzeile (oben) und Navigation (unten) stehen.
 * Passen beide hinein, kommen sie in die Mitte; sonst steht der obere (das fokussierte Häkchen) knapp unter der Kopfzeile, nie darunter.
 */
export function scrollWeg(top: number, bottom: number, oben: number, unten: number): number {
  const luft = unten - oben - (bottom - top);
  return top - oben - (luft >= 16 ? luft / 2 : 8);
}

/** Das erste sichtbare, noch leere Pflichtfeld (auch ein offenes Häkchen oder eine Auswahl ohne Wahl): dorthin gehört der Fokus, nicht auf den Knopf darunter. */
export function leeresPflichtfeld<T extends Parameters<typeof istSichtbar>[0] & { validity?: { valueMissing: boolean } }>(felder: T[]): T | undefined {
  return felder.find((f) => f.validity?.valueMissing === true && istSichtbar(f));
}

/** Ganz im freien Bereich zwischen Kopfzeile und unterer Navigation (die Leiste selbst zählt nicht: sie ist nur da, wenn nichts hier steht). */
export function ganzSichtbar(r: { top: number; bottom: number; height: number }, oben: number, unten: number): boolean {
  // sehr hohe Ziele (das Spielort-Feld) gelten als sichtbar, wenn ihr Anfang im freien Bereich steht
  if (r.height <= 0 || r.top < oben - 1) return false;
  return r.height > unten - oben ? r.top < (oben + unten) / 2 : r.bottom <= unten + 1;
}

/** Von der Kopfzeile abgeschnitten: der echte Knopf ragt nach oben ins Bild (sein unterer Teil ist unter der Kopfzeile zu sehen)? Dann keine Leiste (nie beides), es genügt zurückzuscrollen. Bewusst schon ab 2 px sichtbarem Rest (wie L8, das jeden sichtbaren Rest zählt): lieber keine Leiste als beides. Unten ist es anders: ein Knopf, der unten teilweise im Bild steht, liegt hinter Leiste und Streifen und ist nicht zu sehen. */
export function vonKopfzeileGeschnitten(r: { top: number; bottom: number; height: number }, oben: number): boolean {
  return r.height > 0 && r.top < oben - 1 && r.bottom > oben + 1;
}

type Rechteck = { top: number; bottom: number; height: number };

/**
 * Die ganze Entscheidung der Leiste aus Maßen: Zeigen nur bei genau einem Hauptknopf, wenn weder ein Ziel ganz frei zu sehen ist noch ein HAUPTKNOPF von der Kopfzeile abgeschnitten wird
 * (nie beides). Die Abschneide-Regel gilt nur für Knöpfe, nicht für das Spielort-Feld: dort steht unter der Kopfzeile nur Innenabstand, nichts Bedienbares. Hat die Leiste den Fokus, bleibt sie.
 */
export function leisteSichtbar(knoepfe: Rechteck[], ziele: Rechteck[], oben: number, unten: number, fokussiert = false): boolean {
  const imBild = ziele.some((r) => ganzSichtbar(r, oben, unten)) || knoepfe.some((r) => vonKopfzeileGeschnitten(r, oben));
  return leisteZeigen(knoepfe.length, imBild, fokussiert);
}
