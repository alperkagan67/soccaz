// Look-Hinweis gegen den hellen ersten Frame (Backlog „Look-Marker-Lücke“, 518): der SERVER setzt `data-look-hinweis` am <html> schon im ersten HTML, solange der Plattform-Schalter look_start_enabled AN ist
// (src/server/look-schalter-cache.ts, kurz gecacht; Layout: src/app/layout.tsx). Die Regel darunter färbt den ersten Frame dunkel, bevor irgendein Stream ankommt. Es wird NICHTS im Browser gespeichert
// (Nutzerentscheid 04.12.: kein sessionStorage/localStorage). Kein Nutzerinput, kein Skript: der Wert ist ein fester Attributname ohne Inhalt. Ohne Hinweis (Schalter AUS, Standard) geschieht nichts.
export const LOOK_HINWEIS_ATTRIBUT = "data-look-hinweis";

/**
 * Abbau des Hinweises nach dem ersten Paint (Review-Fund: das Attribut am <html> bleibt sonst bei Client-Navigation und auf Nicht-Look-Seiten stehen):
 * - steht ein Look-Abschnitt ohne Ende-Zeichen im Dokument, übernimmt der Marker (data-look): Attribut weg;
 * - kommt er später per Stream, gilt dasselbe in dem Moment;
 * - ist die Seite fertig geladen und es gibt keinen Look-Abschnitt (Nicht-Look-Seite oder Schalter AUS): Attribut weg UND Hinweis im Speicher gelöscht (der nächste Hartaufruf ist unverändert).
 * Rein (alle Zugriffe kommen von außen), damit es ohne Browser testbar ist. Gibt die Aufräum-Funktion zurück.
 */
export type HinweisUmgebung = {
  hatAttribut: () => boolean;
  entferneAttribut: () => void;
  lookMarkerDa: () => boolean;
  beobachteDokument: (beiAenderung: () => void) => () => void;
  seiteFertig: () => boolean;
  beiFertig: (beiLoad: () => void) => () => void;
  /** Wartet `ms` Millisekunden, dann Rückruf; gibt die Absage zurück. */
  warte: (rueckruf: () => void, ms: number) => () => void;
};

/**
 * Gnadenfrist nach dem Laden: eine Weiterleitung per Client (zum Beispiel /app nach /willkommen) kommt erst NACH dem load-Ereignis (gemessen im Produktionsbau unter 4x CPU-Drosselung: load nach 220 ms,
 * Ziel-Seite nach 1,5 s). Ohne Frist wäre der Hinweis in der Lücke schon weg und der Grund hell. Kommt in der Frist ein Look-Abschnitt, übernimmt der Marker; sonst Abbau samt Speicher-Bit.
 */
export const LOOK_HINWEIS_FRIST_MS = 4000;

export function hinweisAbbauen(env: HinweisUmgebung): () => void {
  if (!env.hatAttribut()) return () => {};
  if (env.lookMarkerDa()) {
    env.entferneAttribut();
    return () => {};
  }
  let erledigt = false;
  let stopBeobachten: () => void = () => {};
  let stopLoad: () => void = () => {};
  let stopWarte: () => void = () => {};
  const aufraeumen = () => {
    stopBeobachten();
    stopLoad();
    stopWarte();
  };
  const abbauen = () => {
    if (erledigt) return;
    erledigt = true;
    aufraeumen(); // zuerst Beobachter und Load-Warten trennen, dann das Attribut abbauen: kein Doppellauf, kein Rückruf nach dem Abbau
    env.entferneAttribut();
  };
  stopBeobachten = env.beobachteDokument(() => {
    if (env.lookMarkerDa()) abbauen();
  });
  const frist = () => {
    if (env.lookMarkerDa()) abbauen();
    else stopWarte = env.warte(abbauen, LOOK_HINWEIS_FRIST_MS);
  };
  if (env.seiteFertig()) frist();
  else stopLoad = env.beiFertig(frist);
  return aufraeumen;
}

/** Gleiche Werte wie LADEN_STIL (src/server/look-laden.ts): dunkler Grund, nur wenn das Attribut gesetzt ist. */
export const LOOK_HINWEIS_STIL = `html[${LOOK_HINWEIS_ATTRIBUT}]{background:#0f1914;color-scheme:dark}html[${LOOK_HINWEIS_ATTRIBUT}] body{--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab;background:#0f1914;color:#eef4f0}`;
