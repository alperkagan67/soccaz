// Look-Hinweis gegen den hellen ersten Frame (Backlog „Look-Marker-Lücke“, 518): der SERVER setzt `data-look-hinweis` am <html> schon im ersten HTML, solange der Plattform-Schalter look_start_enabled AN ist
// (src/server/look-schalter-cache.ts, kurz gecacht; Layout: src/app/layout.tsx). Es wird NICHTS im Browser gespeichert (Nutzerentscheid 04.12.: kein sessionStorage/localStorage).
//
// Die Regel greift NUR, solange der Lade-Fallback der Seite („Lädt…“, Marker `data-laedt`, im Layout in Suspense) im Dokument steht. Dann ist der Grund dunkel, bevor irgendein Stream ankommt. Sobald die Seite da ist,
// fällt der Fallback weg und die Regel endet von selbst: eine Look-Seite trägt ihre eigene dunkle Haut (data-look), eine Seite ohne Look-Hülle bleibt hell (kein Dunkel-Hell-Wechsel, kein Abbau-Skript, keine Frist).
// Kein Nutzerinput, kein Skript: der Wert ist ein fester Attributname ohne Inhalt. Ohne Hinweis (Schalter AUS, Standard) geschieht nichts.
export const LOOK_HINWEIS_ATTRIBUT = "data-look-hinweis";

/** Gleiche Werte wie LADEN_STIL (src/server/look-laden.ts): dunkler Grund, nur mit gesetztem Attribut UND stehendem Lade-Fallback. */
export const LOOK_HINWEIS_STIL = `html[${LOOK_HINWEIS_ATTRIBUT}]:has([data-laedt]){background:#0f1914;color-scheme:dark}html[${LOOK_HINWEIS_ATTRIBUT}]:has([data-laedt]) body{--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab;background:#0f1914;color:#eef4f0}`;
