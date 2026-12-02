/**
 * Eingefügter Einladungslink → Pfad „/einladung/<Token>“ oder null. Reine Funktion, keine Anfrage, nichts wird gespeichert.
 * Ob der Link gilt, prüft allein die Einladungsseite auf dem Server (neutrale Meldung bei falschem oder abgelaufenem Link).
 *
 * Streng, damit daraus nie ein Weiterleitungsziel nach außen wird:
 * - angenommen werden nur ein Pfad „/einladung/<Token>“ oder eine Adresse (http/https) EINER der erlaubten Herkünfte mit genau diesem Pfad;
 * - das Token hat das Muster der Erzeugung (16 Byte als base64url = 22 Zeichen aus A–Z, a–z, 0–9, „-“, „_“);
 * - abgelehnt werden: „//host“, andere Protokolle (javascript:, data:, ftp:), fremde Hosts und Ports, Zugangsdaten in der Adresse, Rückwärtsschrägstrich, Leerraum und Steuerzeichen
 *   innerhalb des Textes (außen werden Leerzeichen und Zeilenumbrüche vom Einfügen abgeschnitten), „..“ und „.“ als Pfadteile, Prozentcodierung, Abfrage („?“) und Anker („#“);
 * - zurückgegeben wird nie die Eingabe, sondern immer der aus dem Token neu gebaute Pfad.
 */
export const TOKEN_MUSTER = /^[A-Za-z0-9_-]{22}$/;
const PFAD_MUSTER = /^\/einladung\/([A-Za-z0-9_-]{22})\/?$/;
const MAX_LAENGE = 300;

function herkunft(adresse: string): string | null {
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

export function einladungsPfad(eingabe: string, erlaubteHerkuenfte: readonly (string | null | undefined)[]): string | null {
  const text = eingabe.trim();
  if (text.length === 0 || text.length > MAX_LAENGE) return null;
  if (/[\s\\\u0000-\u001f\u007f]/.test(text)) return null; // Leerraum, Rückwärtsschrägstrich, Steuerzeichen mitten im Text
  if (text.startsWith("//")) return null; // protokollrelative Adresse (Open Redirect)

  let rest: string;
  if (text.startsWith("/")) {
    rest = text;
  } else {
    if (!/^https?:\/\//i.test(text)) return null; // javascript:, data:, ftp: und alles ohne Protokoll
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return null;
    }
    if (url.username || url.password) return null;
    const erlaubt = erlaubteHerkuenfte.map((h) => (h ? herkunft(h) : null)).filter((h): h is string => h !== null);
    if (!erlaubt.includes(url.origin)) return null;
    // den Pfad aus dem ROHEN Text lesen: die URL-Klasse würde „..“ still wegrechnen
    rest = text.replace(/^https?:\/\/[^/?#]*/i, "");
  }
  const treffer = PFAD_MUSTER.exec(rest);
  return treffer ? `/einladung/${treffer[1]}` : null;
}
