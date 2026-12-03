// Web-Push: Die Adresse eines Abos kommt vom Browser und damit vom Nutzer; der Server schickt später selbst dorthin. Darum nur https und nur die Hosts der bekannten Push-Dienste (Backlog 447).
// Ohne Datenbank und ohne Namensauflösung (es wird keine IP ermittelt oder gespeichert).

/** Genaue Hosts (Chrome und andere über Firebase). */
const GENAU = ["fcm.googleapis.com", "android.googleapis.com"];
/** Dienste mit wechselnden Unternamen: Mozilla (Firefox), Apple (Safari), Windows (Edge, WNS). Nur UNTER diesen Namen, mit Punkt davor. */
const UNTER = ["push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

export const PUSH_ADRESSE_MAX = 2048;

/**
 * Darf der Server an diese Adresse senden? Neben der Zerlegung wird verlangt, dass der Text WÖRTLICH mit "https://<Host>/" beginnt: So sehen alle Zerleger denselben Host
 * (web-push nutzt den alten Node-Zerleger), und Benutzerangaben, Portangaben, Rückstriche, Großschreibung oder ein Punkt am Ende fallen weg.
 */
export function erlaubtePushAdresse(adresse: unknown): boolean {
  if (typeof adresse !== "string" || adresse.length > PUSH_ADRESSE_MAX) return false;
  if (/[^\x21-\x7e]/.test(adresse) || adresse.includes("\\")) return false;
  let url: URL;
  try {
    url = new URL(adresse);
  } catch {
    return false;
  }
  const host = url.hostname;
  if (url.protocol !== "https:" || !adresse.startsWith(`https://${host}/`)) return false;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return false;
  return GENAU.includes(host) || UNTER.some((d) => host.endsWith(`.${d}`));
}
