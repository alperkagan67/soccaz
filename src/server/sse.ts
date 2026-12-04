import { STREAM_GRENZEN, verbindungsZaehler } from "@/lib/stream-grenze";
import { ALL_MATCHES, subscribeToLobby } from "./realtime";

const HEARTBEAT_MS = 25_000;
const RETRY_AFTER_S = 30;

// Ein Zähler je Prozess (wie der Realtime-Hub auf globalThis, damit alle Routen denselben benutzen)
const global_ = globalThis as unknown as { streamZaehler?: ReturnType<typeof verbindungsZaehler> };
export const streamZaehler = () => (global_.streamZaehler ??= verbindungsZaehler(STREAM_GRENZEN));

/** Baut eine SSE-Antwort, die bei jeder Änderung des Spiels ein "update"-Ereignis sendet. Über den Obergrenzen (`stream-grenze.ts`): 429 bzw. 503. */
export function createMatchStream(request: Request, matchId: string, konto: string | null): Response {
  const platz = streamZaehler().belege(konto, matchId === ALL_MATCHES ? null : matchId.toLowerCase());
  if (typeof platz === "string") {
    return new Response("Gerade zu viele Live-Verbindungen.", {
      status: platz === "konto" ? 429 : 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": String(RETRY_AFTER_S) },
    });
  }
  const encoder = new TextEncoder();
  let beendet = false;
  let abbauen = () => {};
  // Genau einmal, egal ob durch Abbruch, cancel, Sendefehler oder Fehler beim Start
  const cleanup = () => {
    if (beendet) return;
    beendet = true;
    platz();
    abbauen();
  };

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      request.signal.addEventListener("abort", cleanup);
      if (request.signal.aborted) cleanup();
      let unsubscribe: () => void;
      try {
        unsubscribe = await subscribeToLobby(matchId, () => send("event: update\ndata: 1\n\n"));
      } catch (error) {
        cleanup();
        throw error;
      }
      if (beendet) {
        // während des Abonnierens abgebrochen: sofort wieder abbestellen
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* schon geschlossen */
        }
        return;
      }
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      abbauen = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* schon geschlossen */
        }
      };
      send("retry: 3000\n\n: verbunden\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
