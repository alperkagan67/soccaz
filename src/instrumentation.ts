import type { Instrumentation } from "next";
import { erlaubeFesteMeldung, installiereLogFilter, nurEreignisse, fehlerZeile, SENTRY_FILTER, sentryIntegrationen, sichererFehler } from "@/lib/log-filter";
import { turnierOnlyWarnung } from "@/lib/turnier-only";
import { LIVE_SCHLUESSEL_MELDUNG, liveSchluesselVerboten, STARTSPERRE_MELDUNG, startVerboten } from "./lib/startsperre";

/** Wird beim Start des Servers einmal ausgeführt: Fehlerüberwachung und Zeitplaner. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Zuerst: in Produktion und Staging geht keine Protokollzeile (auch nicht die von Next.js selbst) ungefiltert hinaus; im Dev-Server bleiben die vollen Meldungen sichtbar
  if (process.env.NODE_ENV === "production") installiereLogFilter();
  erlaubeFesteMeldung(STARTSPERRE_MELDUNG);

  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/node");
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV,
      tracesSampleRate: 0,
      ...SENTRY_FILTER,
      integrations: sentryIntegrationen(Sentry), // ohne Sitzungspakete (an der Allowlist vorbei), Ablehnungen nie als Text auf die Konsole
      transport: nurEreignisse(Sentry.makeNodeTransport), // nur Ereignisse verlassen das Programm
    });
  }

  // Startsperre (fail closed): PAYMENTS_FAKE=1 in Produktion/Staging verweigert den Start; nicht beim Build, nicht im Dev-/Test-Server (src/lib/startsperre.ts)
  if (startVerboten()) {
    console.error(JSON.stringify({ level: "fatal", message: STARTSPERRE_MELDUNG }));
    if (process.env.SENTRY_DSN) {
      const Sentry = await import("@sentry/node");
      Sentry.captureException(new Error(STARTSPERRE_MELDUNG));
      await Sentry.flush(2000);
    }
    throw new Error(STARTSPERRE_MELDUNG);
  }

  // Ein Live-Schlüssel außerhalb der Produktion verweigert den Start (src/lib/startsperre.ts); nur die feste Meldung, nie der Wert
  if (liveSchluesselVerboten()) {
    console.error(JSON.stringify({ level: "fatal", message: LIVE_SCHLUESSEL_MELDUNG }));
    throw new Error(LIVE_SCHLUESSEL_MELDUNG);
  }

  // Turnier 12.12.: In Produktion MUSS die Betriebsart ausdrücklich gesetzt sein (TURNIER_ONLY=1 oder =0); ohne die Variable bleibt der Betrieb offen und das steht hier im Protokoll (ohne Wert, ohne Geheimnis).
  if (turnierOnlyWarnung(process.env)) {
    console.warn("[start] WARNUNG: TURNIER_ONLY ist in Produktion nicht gesetzt oder ungültig (nur 1 schaltet ein; 1 = nur Turniere, 0 = bewusst alles offen). Pflichtvariable im Betriebsablauf.");
  }

  const enabled = process.env.ENABLE_SCHEDULER ?? (process.env.NODE_ENV === "production" ? "1" : "0");
  if (enabled === "1" && process.env.DATABASE_URL) {
    const { startScheduler } = await import("./server/scheduler");
    await startScheduler().catch((error) => console.error("[scheduler] Start fehlgeschlagen:", fehlerZeile(error)));
  }
}

/** Jeder unbehandelte Serverfehler landet strukturiert im Protokoll und, falls konfiguriert, in Sentry. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // Nie message, detail oder den Request-Pfad (Einladungstoken in ?t= und /einladung/<token>): nur Klasse, Code, digest, Stack-Stellen und die Route als Muster
  const fehler = sichererFehler(error);
  console.error(
    JSON.stringify({
      level: "error",
      error: fehler,
      digest: fehler.digest,
      method: request.method,
      route: context.routePath,
      type: context.routeType,
    }),
  );
  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/node");
    Sentry.captureException(error, { tags: { route: context.routePath, routeType: context.routeType, method: request.method }, extra: { digest: fehler.digest } });
  }
};
