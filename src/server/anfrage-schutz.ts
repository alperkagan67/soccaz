// Schutz für schreibende Routen mit Cookie-Anmeldung (Bilder hochladen und löschen): Anfrage nur von der eigenen Seite, Inhalt nur bis zu einer festen Größe.

/**
 * Kommt die Anfrage von der eigenen Seite? Browser senden bei POST und DELETE den Origin-Header; fehlt er, zählt nur ein ausdrückliches
 * "Sec-Fetch-Site: same-origin". Ohne beide Angaben oder bei einem unlesbaren Wert: nein.
 */
export function vonEigenerSeite(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin) {
    try {
      return host !== null && new URL(origin).host === host;
    } catch {
      return false; // z. B. "null" aus einer Sandbox
    }
  }
  return request.headers.get("sec-fetch-site") === "same-origin";
}

/** Liest den Inhalt mit Byte-Zähler und bricht über `max` Bytes ab (null), auch ohne oder mit falscher Content-Length. */
export async function inhaltBegrenzt(request: Request, max: number): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const teile: Uint8Array[] = [];
  let summe = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    summe += value.byteLength;
    if (summe > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    teile.push(value);
  }
  return Buffer.concat(teile);
}
