// Fehler vor Containerprotokoll UND Sentry filtern. Anlass: Drizzle-Fehler tragen die SQL-Parameterwerte in message/params (E-Mail, Namen, Token), Postgres-Fehler die Werte in detail, Request-Pfade Einladungstoken.
// Grundsatz ALLOWLIST: aus einem Fehler verlassen nur Fehlerklasse, Code, digest, Constraint-Name und Stack-Stellen das Programm, NIE message, detail, query, params oder andere Felder.
// Freier Text (eigene Protokollzeilen, Fremdbibliotheken) wird zusätzlich nach bekannten Mustern geschwärzt (zweite Sicherung, bewusst kein Ersatz für die Allowlist). Ohne Node-Abhängigkeiten.

/** Feste, selbst geschriebene Meldungen ohne Daten, die erhalten bleiben dürfen. */
const FESTE_MELDUNGEN = new Set<string>();
export const erlaubeFesteMeldung = (text: string) => void FESTE_MELDUNGEN.add(text);

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;
// SQLSTATE (23505), System-/Node-Codes (ECONNREFUSED, ERR_X), Konstanten und Anbietercodes in Kleinbuchstaben (card_declined). Kein Freitext, keine Adressen.
const CODE = /^(?:[0-9A-Z]{5}|[A-Z][A-Z0-9_]{1,48}|[a-z]{2,20}(?:_[a-z]{2,20}){0,6})$/;
const DIGEST = /^\d{1,20}(?:@E\d{1,6})?$/;
const BEZEICHNER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
// Nur echte Stack-Zeilen: "    at name (pfad:zeile:spalte)" oder "    at pfad:zeile:spalte"
const FRAME = /^\s+at (?:[^()\n]{0,200} \()?(?:file:|node:|webpack|turbopack|\/|[A-Za-z]:[\\/])[^()\n]*(?:\([^()\n]*\)[^()\n]*)*:\d+:\d+\)?$/;

export type SichererFehler = { type: string; code?: string; digest?: string; constraint?: string; message?: string; frames: string[]; cause?: SichererFehler };

const feld = (e: object, k: string): unknown => {
  try {
    return (e as Record<string, unknown>)[k];
  } catch {
    return undefined;
  }
};
const passt = (v: unknown, re: RegExp): string | undefined => (typeof v === "string" && re.test(v) ? v : undefined);

export function istFehlerartig(v: unknown): v is object {
  return v instanceof Error || (typeof v === "object" && v !== null && typeof feld(v, "message") === "string" && typeof feld(v, "stack") === "string");
}

/** Stack ohne Kopfzeilen: die Meldung (auch mehrzeilig) wird zuerst entfernt, damit ihr Inhalt nie als Stack-Zeile durchgeht. */
function frames(e: object): string[] {
  const stack = feld(e, "stack");
  if (typeof stack !== "string") return [];
  const message = feld(e, "message");
  let rest = stack;
  if (typeof message === "string" && message) {
    const i = stack.lastIndexOf(message);
    if (i >= 0) rest = stack.slice(i + message.length);
  }
  return rest.split("\n").filter((l) => FRAME.test(l)).slice(0, 20);
}

export function sichererFehler(error: unknown, tiefe = 0): SichererFehler {
  if (typeof error !== "object" || error === null) return { type: `Wert_${typeof error}`, frames: [] };
  const klasse = passt((error as { constructor?: { name?: unknown } }).constructor?.name, NAME);
  const name = passt(feld(error, "name"), NAME);
  const message = feld(error, "message");
  const out: SichererFehler = {
    type: (klasse && klasse !== "Error" && klasse !== "Object" ? klasse : (name ?? klasse)) ?? "Error",
    code: passt(feld(error, "code"), CODE),
    digest: passt(feld(error, "digest"), DIGEST),
    constraint: passt(feld(error, "constraint") ?? feld(error, "constraint_name"), BEZEICHNER),
    message: typeof message === "string" && FESTE_MELDUNGEN.has(message) ? message : undefined,
    frames: frames(error),
  };
  const cause = feld(error, "cause");
  if (cause !== undefined && cause !== null && tiefe < 4) out.cause = sichererFehler(cause, tiefe + 1);
  return out;
}

function zeilen(f: SichererFehler): string {
  const kopf = [f.type, f.code && `code=${f.code}`, f.digest && `digest=${f.digest}`, f.constraint && `constraint=${f.constraint}`, f.message && `"${f.message}"`].filter(Boolean).join(" ");
  return [kopf, ...f.frames, ...(f.cause ? [`  cause: ${zeilen(f.cause)}`] : [])].join("\n");
}
export const fehlerZeile = (error: unknown): string => zeilen(sichererFehler(error));

/** Zweite Sicherung für freien Text: bekannte Muster schwärzen. */
export function schwaerze(text: string): string {
  return text
    .replace(/(Failed query:)[\s\S]*/g, "$1 [entfernt]")
    .replace(/\bparams:[\s\S]*/gi, "params: [entfernt]")
    .replace(/Key \([^)\n]*\)=\([\s\S]*?\)(?= |\.|$)/g, "Key [entfernt]")
    .replace(/[^\s"'<>()[\]{},;:=\/?&]+(?:@|%40)[^\s"'<>()[\]{},;:\/?&]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/(\/(?:einladung|spiel|overlay)\/)[^\s"'?#/\\]+/g, "$1[token]")
    .replace(/\?[^\s"'\\]*/g, (q) => (/[=]/.test(q) ? "?[query]" : q))
    .replace(/\b(authorization|cookie|set-cookie)\b\s*[:=][^\n]*/gi, "$1: [entfernt]")
    .replace(/\b(?:Bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/g, "Bearer [token]");
}

/** Ein Argument einer Protokollzeile entschärfen. */
export function sicheresArgument(arg: unknown, tiefe = 0): unknown {
  if (typeof arg === "string") return schwaerze(arg);
  if (typeof arg === "function") return "[Funktion]";
  if (arg === null || typeof arg !== "object") return arg;
  if (istFehlerartig(arg)) return fehlerZeile(arg);
  if (tiefe >= 3) return "[…]";
  if (Array.isArray(arg)) return (arg as unknown[]).slice(0, 20).map((v) => sicheresArgument(v, tiefe + 1));
  return Object.fromEntries(Object.entries(arg).slice(0, 30).map(([k, v]) => [k, /e-?mail|name|token|cookie|secret|password|params|authorization/i.test(k) ? "[entfernt]" : sicheresArgument(v, tiefe + 1)]));
}

type Konsole = Pick<Console, "log" | "info" | "warn" | "error" | "debug" | "trace">;
const GEFILTERT = Symbol.for("soccaz.logfilter");

/** Alle Protokollausgaben filtern, auch die von Next.js selbst (unbehandelte Fehler) und von Bibliotheken. Mehrfaches Aufrufen ist wirkungslos. */
export function installiereLogFilter(konsole: Konsole = console): void {
  for (const m of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    const original = konsole[m] as ((...a: unknown[]) => void) & { [GEFILTERT]?: true };
    if (original[GEFILTERT]) continue;
    const gefiltert = Object.assign((...args: unknown[]) => original.apply(konsole, args.map((a) => sicheresArgument(a))), { [GEFILTERT]: true as const });
    konsole[m] = gefiltert;
  }
}

// ---------------------------------------------------------------------------------------------
// Sentry: das Ereignis wird NEU aufgebaut (Allowlist), nicht bereinigt: Anfrage (URL, Kopfzeilen, Cookies), Nutzer, Breadcrumbs, Kontexte, Meldungen und Variablen entfallen vollständig.
// ---------------------------------------------------------------------------------------------

type Frame = { filename?: string; function?: string; lineno?: number; colno?: number; in_app?: boolean; module?: string };
type Wert = { type?: string; value?: string; stacktrace?: { frames?: Frame[] }; mechanism?: { type: string; handled?: boolean } };
export type SentryEreignis = {
  event_id?: string;
  timestamp?: number;
  level?: string;
  platform?: string;
  environment?: string;
  release?: string;
  sdk?: unknown;
  debug_meta?: unknown;
  exception?: { values?: Wert[] };
  tags?: Record<string, unknown>;
  extra?: Record<string, unknown>;
};

const ROUTE = /^\/[A-Za-z0-9_\-./[\]()@]{0,200}$/;

export function filtereSentryEreignis(event: SentryEreignis, hint?: { originalException?: unknown }): SentryEreignis {
  // Kette in der Reihenfolge von Sentry: Ursache zuerst, der geworfene Fehler zuletzt
  const kette: SichererFehler[] = [];
  for (let f: SichererFehler | undefined = hint?.originalException === undefined ? undefined : sichererFehler(hint.originalException); f; f = f.cause) kette.unshift(f);
  const werte = event.exception?.values ?? [];
  const versatz = werte.length - kette.length;
  const tags: Record<string, string> = {};
  const route = passt(event.tags?.route, ROUTE);
  const art = passt(event.tags?.routeType, NAME);
  const method = passt(event.tags?.method, NAME);
  if (route) tags.route = route;
  if (art) tags.routeType = art;
  if (method) tags.method = method;
  const letzter = kette.at(-1);
  if (letzter?.code) tags.code = letzter.code;
  const ursache = kette.find((f) => f.code || f.constraint);
  if (ursache?.code) tags.code ??= ursache.code;
  if (ursache?.constraint) tags.constraint = ursache.constraint;
  const digest = passt(event.extra?.digest, DIGEST) ?? letzter?.digest;
  return {
    event_id: event.event_id,
    timestamp: event.timestamp,
    level: event.level,
    platform: event.platform,
    environment: event.environment,
    release: event.release,
    sdk: event.sdk,
    debug_meta: event.debug_meta,
    exception: {
      values: werte.map((w, i) => {
        const f = kette[i - versatz];
        return {
          type: f?.type ?? passt(w.type, NAME) ?? "Error",
          value: [f?.message, f?.code && `code=${f.code}`, f?.constraint && `constraint=${f.constraint}`].filter(Boolean).join(" "),
          mechanism: w.mechanism ? { type: passt(w.mechanism.type, /^[A-Za-z0-9_.:]{1,60}$/) ?? "generic", handled: w.mechanism.handled } : undefined,
          stacktrace: w.stacktrace?.frames ? { frames: w.stacktrace.frames.map(({ filename, function: fn, lineno, colno, in_app, module }) => ({ filename: filename && schwaerze(filename), function: fn && schwaerze(fn), lineno, colno, in_app, module: module && schwaerze(module) })) } : undefined,
        };
      }),
    },
    tags,
    extra: digest ? { digest } : {},
  };
}

/** Für Sentry.init: nie Standard-Personendaten, keine Breadcrumbs, jedes Ereignis durch die Allowlist. */
export const SENTRY_FILTER = {
  sendDefaultPii: false,
  includeLocalVariables: false,
  beforeBreadcrumb: () => null,
  // Der Typ des Sentry-Ereignisses ist weiter als die Allowlist: bewusst nur die oben genannten Felder
  beforeSend: <E>(event: E, hint?: { originalException?: unknown }): E => filtereSentryEreignis(event as SentryEreignis, hint) as E,
  beforeSendTransaction: () => null,
};
