/**
 * Live-Verbindung im Browser. Bei einer gewöhnlichen Unterbrechung verbindet EventSource selbst neu. Lehnt der Server ab (z. B. Obergrenze erreicht),
 * gibt EventSource endgültig auf (readyState CLOSED, Retry-After wird nicht beachtet): dann hier mit wachsendem Abstand neu versuchen.
 */
const ERSTER_ABSTAND_MS = 30_000;
const GROESSTER_ABSTAND_MS = 300_000;
const GESCHLOSSEN = 2; // EventSource.CLOSED

/** Abstand vor dem n-ten neuen Versuch (ab 0), mit Streuung, damit nicht alle gleichzeitig kommen. */
export const wiederholNachMs = (versuch: number, zufall: number = Math.random()): number =>
  Math.round(Math.min(ERSTER_ABSTAND_MS * 2 ** versuch, GROESSTER_ABSTAND_MS) * (1 + zufall * 0.2));

export function liveVerbindung(
  url: string,
  auf: { online: (verbunden: boolean) => void; update: () => void },
  Quelle: typeof EventSource = EventSource,
  zufall: () => number = Math.random,
): () => void {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let versuch = 0;
  let beendet = false;

  const verbinde = () => {
    timer = undefined;
    source = new Quelle(url);
    source.onopen = () => {
      versuch = 0;
      auf.online(true);
    };
    source.onerror = () => {
      auf.online(false);
      if (beendet || timer !== undefined || source.readyState !== GESCHLOSSEN) return;
      timer = setTimeout(verbinde, wiederholNachMs(versuch++, zufall()));
    };
    source.addEventListener("update", () => auf.update());
  };

  verbinde();
  return () => {
    beendet = true;
    clearTimeout(timer);
    source.close();
  };
}
