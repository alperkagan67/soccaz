// Fehler vor Containerprotokoll UND Sentry filtern. Anlass: Drizzle-Fehler tragen die SQL-Parameterwerte in message/params (E-Mail, Namen, Token), Postgres-Fehler die Werte in detail, Request-Pfade Einladungstoken.
// Grundsatz ALLOWLIST: aus einem Fehler verlassen nur Fehlerklasse, Code, digest, Constraint-Name und Stack-Stellen das Programm, NIE message, detail, query, params oder andere Felder; aus fremden Objekten nur
// Zahlen, Wahrheitswerte, UUIDs und wenige freigegebene Schlüssel. Freier Text wird zusätzlich nach bekannten Mustern geschwärzt (zweite Sicherung, kein Ersatz für die Allowlist).
// Der Filter wirft NIE: im Zweifel wird nichts ausgegeben ("[Filterfehler]" bzw. kein Sentry-Ereignis). Ohne Node-Abhängigkeiten.

const FILTERFEHLER = "[Filterfehler]";
const ENTFERNT = "[entfernt]";

/** Feste, selbst geschriebene Meldungen ohne Daten, die erhalten bleiben dürfen. */
const FESTE_MELDUNGEN = new Set<string>();
export const erlaubeFesteMeldung = (text: string) => void FESTE_MELDUNGEN.add(text);

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;
// SQLSTATE (23505), System-/Node-Codes (ECONNREFUSED, ERR_X), Konstanten und Anbietercodes in Kleinbuchstaben (card_declined). Kein Freitext, keine Adressen.
const CODE = /^(?:[0-9A-Z]{5}|[A-Z][A-Z0-9_]{1,48}|[a-z]{2,20}(?:_[a-z]{2,20}){0,6})$/;
const DIGEST = /^\d{1,20}(?:@E\d{1,6})?$/;
const BEZEICHNER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Nur echte Stack-Zeilen einer Programmdatei: "    at name (pfad.js:zeile:spalte)" oder "    at pfad.js:zeile:spalte"
const FRAME = /^\s+at (?:(?:async )?[^()\n]{0,200}? \()?((?:file:|node:|webpack|turbopack|\/|[A-Za-z]:[\\/])[^\n]{0,400}?(?:\.[cm]?[jt]sx?|^node:[^\n]{0,200}?|node:[a-z_/]+)(?:\?[^:()\n]{0,40})?):(\d+):(\d+)\)?$/;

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
  try {
    return v instanceof Error || (typeof v === "object" && v !== null && typeof feld(v, "message") === "string" && typeof feld(v, "stack") === "string");
  } catch {
    return false;
  }
}

/**
 * Stack-Stellen ohne Kopfzeilen. Die Meldung (auch mehrzeilig) wird zuerst herausgeschnitten; steht sie nicht mehr im Stack (nachträglich geändert), gibt es KEINE Stellen,
 * weil sonst Zeilen der alten Meldung als Stelle durchgehen könnten.
 */
function frames(e: object): string[] {
  const stack = feld(e, "stack");
  if (typeof stack !== "string") return [];
  const message = feld(e, "message");
  let rest = stack;
  if (typeof message === "string" && message) {
    const i = stack.lastIndexOf(message);
    if (i < 0) return [];
    rest = stack.slice(i + message.length);
  }
  return rest.split("\n").filter((l) => l.length <= 700 && FRAME.test(l)).slice(0, 20);
}

function baue(error: unknown, tiefe: number): SichererFehler {
  if (typeof error !== "object" || error === null) return { type: `Wert_${typeof error}`, frames: [] };
  const konstruktor = feld(error, "constructor");
  const klasse = typeof konstruktor === "function" ? passt(feld(konstruktor, "name"), NAME) : undefined;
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
  if (cause !== undefined && cause !== null && tiefe < 4) out.cause = baue(cause, tiefe + 1);
  return out;
}

export function sichererFehler(error: unknown): SichererFehler {
  try {
    return baue(error, 0);
  } catch {
    return { type: "Filterfehler", frames: [] };
  }
}

function zeilen(f: SichererFehler): string {
  const kopf = [f.type, f.code && `code=${f.code}`, f.digest && `digest=${f.digest}`, f.constraint && `constraint=${f.constraint}`, f.message && `"${f.message}"`].filter(Boolean).join(" ");
  return [kopf, ...f.frames, ...(f.cause ? [`  cause: ${zeilen(f.cause)}`] : [])].join("\n");
}
export const fehlerZeile = (error: unknown): string => zeilen(sichererFehler(error));

// Freitext wird vor den Mustern gekürzt (an einer Wortgrenze, damit keine halbe Adresse übrig bleibt)
const MAX_TEXT = 8000;
function kuerze(text: string): string {
  if (text.length <= MAX_TEXT) return text;
  const stueck = text.slice(0, MAX_TEXT);
  const grenze = Math.max(stueck.lastIndexOf(" "), stueck.lastIndexOf("\n"));
  return `${stueck.slice(0, Math.max(grenze, 0))} [gekürzt]`;
}

const GEHEIME_SCHLUESSEL = "cookie|set-cookie|authorization|access_token|id_token|refresh_token|token|sessionToken|name|nickname|email|password|secret|detail|params|parameters|values|query|where";
const JSON_WERT = new RegExp(`("(?:${GEHEIME_SCHLUESSEL})"\\s*:\\s*)("(?:\\\\.|[^"\\\\])*"|\\[[^\\]]*\\]|\\{[^}]*\\}|[^,}\\s]+)`, "gi");

/** Zweite Sicherung für freien Text: bekannte Muster schwärzen. */
export function schwaerze(text: string): string {
  return kuerze(text)
    // Ein Stack als TEXT (z. B. reason.stack aus einer Bibliothek): nach "...Error:", "error:" (pg) oder "TypeError [CODE]:" entfällt die Meldung bis zur ersten Stelle, sonst bis zum Ende
    .replace(/(?<![A-Za-z])((?:[A-Za-z]{0,60}(?:Error|Exception)|error)(?: \[[A-Z0-9_]{1,60}\])?): (?!\[entfernt\])[\s\S]*?(?=\n\s+at |(?![\s\S]))/g, `$1: ${ENTFERNT}`)
    .replace(/(Failed query:)[\s\S]*/g, `$1 ${ENTFERNT}`)
    .replace(/\bparams:[\s\S]*/gi, `params: ${ENTFERNT}`)
    .replace(/Key \([^)\n]{0,200}\)=\([\s\S]{0,500}?\)(?= |\.|$)/g, `Key ${ENTFERNT}`)
    .replace(JSON_WERT, `$1"${ENTFERNT}"`)
    .replace(/(?:__Secure-|__Host-)?(?:authjs|next-auth)\.[A-Za-z0-9.-]{1,60}=[^\s;"']+/gi, "[cookie]")
    .replace(/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_.-]+/g, "[token]")
    .replace(/[^\s"'<>()[\]{},;:=/?&]{1,64}(?:@|%40)[^\s"'<>()[\]{},;:/?&@]{1,255}\.[A-Za-z]{2,24}/g, "[email]")
    .replace(/(\/(?:einladung|spiel|overlay)\/)[^\s"'?#/\\]+/g, "$1[token]")
    .replace(/(%2F(?:einladung|spiel|overlay)%2F)[^\s"'&%]+/gi, "$1[token]")
    .replace(/%3F[^\s"']*%3D[^\s"']*/gi, "%3F[query]")
    .replace(/\?[^\s"'\\]*/g, (q) => (q.includes("=") ? "?[query]" : q))
    .replace(/(?<![A-Za-z0-9_])(t|token|access_token|id_token|refresh_token|state|secret|password)=(?!\[)[^\s&"']+/gi, `$1=${ENTFERNT}`)
    .replace(/\b(authorization|cookie|set-cookie)\b\s*[:=]\s*(?!\[)[^\n]*/gi, `$1: ${ENTFERNT}`)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/g, "Bearer [token]");
}

// Schlüssel fremder Objekte, deren Textwert erhalten bleibt (mit Prüfung des Werts)
const TEXT_ERLAUBT: Record<string, RegExp> = { level: NAME, method: NAME, type: NAME, routeType: NAME, code: CODE, constraint: BEZEICHNER, digest: DIGEST, route: /^\/[A-Za-z0-9_\-./[\]()@]{0,200}$/, stage: /^[a-z]{1,10}(?::\d{1,4})?$/ };

function wert(v: unknown, schluessel: string | null, tiefe: number): unknown {
  if (v === null || v === undefined || typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return v;
  if (typeof v === "string") return UUID.test(v) || (schluessel !== null && TEXT_ERLAUBT[schluessel]?.test(v)) ? v : ENTFERNT;
  if (typeof v !== "object") return ENTFERNT;
  if (istFehlerartig(v)) return fehlerZeile(v);
  if (tiefe >= 3) return "[…]";
  if (Array.isArray(v)) return (v as unknown[]).slice(0, 20).map((x) => wert(x, null, tiefe + 1));
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v).slice(0, 30)) {
    if (BEZEICHNER.test(k)) out[k] = wert(feld(v, k), k, tiefe + 1); // ein Schlüssel, der selbst Daten ist (z. B. eine Adresse), entfällt
  }
  return out;
}

/** Ein Argument einer Protokollzeile entschärfen: Texte nach Mustern, Fehler und Objekte nach der Allowlist. */
export function sicheresArgument(arg: unknown): unknown {
  try {
    return typeof arg === "string" ? schwaerze(arg) : wert(arg, null, 0);
  } catch {
    return FILTERFEHLER;
  }
}

/** Alle Argumente einer Zeile: nach "params:" bzw. "Failed query:" sind auch die folgenden Argumente Werte und entfallen. */
export function sichereArgumente(args: unknown[]): unknown[] {
  try {
    const ab = args.findIndex((a) => typeof a === "string" && /\b(?:params|Failed query)\s*:/i.test(a.slice(0, MAX_TEXT)));
    return args.map((a, i) => (ab >= 0 && i > ab ? ENTFERNT : sicheresArgument(a)));
  } catch {
    return [FILTERFEHLER];
  }
}

const METHODEN = ["log", "info", "warn", "error", "debug", "trace", "dir", "table", "group", "groupCollapsed"] as const;
type Konsole = Partial<Pick<Console, (typeof METHODEN)[number]>>;
const GEFILTERT = Symbol.for("soccaz.logfilter");

/** Alle Protokollausgaben filtern, auch die von Next.js selbst (unbehandelte Fehler) und von Bibliotheken. Mehrfaches Aufrufen ist wirkungslos. */
export function installiereLogFilter(konsole: Konsole = console): void {
  for (const m of METHODEN) {
    const original = konsole[m] as (((...a: unknown[]) => void) & { [GEFILTERT]?: true }) | undefined;
    if (!original || original[GEFILTERT]) continue;
    const gefiltert = Object.assign((...args: unknown[]) => original.apply(konsole, sichereArgumente(args)), { [GEFILTERT]: true as const });
    (konsole as Record<string, unknown>)[m] = gefiltert;
  }
}

// ---------------------------------------------------------------------------------------------
// Auth.js: der Standard-Logger gibt message, cause.err.stack und details als TEXT aus (an der Allowlist vorbei)
// ---------------------------------------------------------------------------------------------

export const AUTH_LOGGER = {
  error(error: unknown): void {
    const art = typeof error === "object" && error !== null ? passt(feld(error, "type"), NAME) : undefined;
    const cause = typeof error === "object" && error !== null ? feld(error, "cause") : undefined;
    const ursache = typeof cause === "object" && cause !== null ? feld(cause, "err") : undefined;
    console.error(`[auth][error] ${art ?? ""}`.trim(), fehlerZeile(error), ...(ursache === undefined ? [] : [`ursache: ${fehlerZeile(ursache)}`]));
  },
  warn(code: unknown): void {
    console.warn(`[auth][warn] ${passt(code, /^[a-z][a-z-]{0,60}$/) ?? ""}`.trim());
  },
  debug(): void {},
};

// ---------------------------------------------------------------------------------------------
// Sentry: das Ereignis wird NEU aufgebaut (Allowlist), nicht bereinigt: Anfrage (URL, Kopfzeilen, Cookies), Nutzer, Breadcrumbs, Kontexte, Meldungen und Variablen entfallen vollständig.
// Auch die Stack-Stellen kommen NICHT von Sentry (dessen Parser liest Meldungszeilen mit "at " als Stelle), sondern aus dem gefilterten Fehler; ohne den Fehler gibt es keine.
// ---------------------------------------------------------------------------------------------

type Frame = { filename?: string; function?: string; lineno?: number; colno?: number; in_app?: boolean };
type Wert = { type?: string; value?: string; stacktrace?: { frames?: Frame[] }; mechanism?: { type?: string; handled?: boolean } };
export type SentryEreignis = {
  event_id?: string;
  timestamp?: number;
  level?: string;
  platform?: string;
  environment?: string;
  release?: string;
  sdk?: unknown;
  exception?: { values?: Wert[] };
  tags?: Record<string, unknown>;
  extra?: Record<string, unknown>;
};

const ROUTE = TEXT_ERLAUBT.route;

function sentryFrame(zeile: string): Frame {
  const m = FRAME.exec(zeile);
  if (!m) return {};
  const fn = /^\s+at (?:async )?([^()\n]{1,200}?) \(/.exec(zeile)?.[1];
  return { function: fn && schwaerze(fn), filename: schwaerze(m[1]), lineno: Number(m[2]), colno: Number(m[3]), in_app: !m[1].includes("node_modules") && !m[1].startsWith("node:") };
}

export function filtereSentryEreignis(event: SentryEreignis, hint?: { originalException?: unknown }): SentryEreignis {
  // Kette in der Reihenfolge von Sentry: Ursache zuerst, der geworfene Fehler zuletzt
  const kette: SichererFehler[] = [];
  const roh = hint?.originalException;
  for (let f: SichererFehler | undefined = typeof roh === "object" && roh !== null ? sichererFehler(roh) : undefined; f; f = f.cause) kette.unshift(f);
  const gesendet = event.exception?.values ?? [];
  const letzterWert = gesendet.at(-1);
  const mechanism = letzterWert?.mechanism ? { type: passt(letzterWert.mechanism.type, /^[A-Za-z0-9_.:-]{1,60}$/) ?? "generic", handled: letzterWert.mechanism.handled } : undefined;
  const values: Wert[] = kette.length
    ? kette.map((f, i) => ({
        type: f.type,
        value: [f.message, f.code && `code=${f.code}`, f.constraint && `constraint=${f.constraint}`].filter(Boolean).join(" "),
        mechanism: i === kette.length - 1 ? mechanism : undefined,
        stacktrace: f.frames.length ? { frames: f.frames.map(sentryFrame).reverse() } : undefined,
      }))
    : gesendet.map((w) => ({ type: passt(w.type, NAME) ?? "Error", value: "" }));
  const tags: Record<string, string> = {};
  const route = passt(event.tags?.route, ROUTE);
  const art = passt(event.tags?.routeType, NAME);
  const method = passt(event.tags?.method, NAME);
  if (route) tags.route = route;
  if (art) tags.routeType = art;
  if (method) tags.method = method;
  const ursache = kette.find((f) => f.code || f.constraint);
  const code = kette.at(-1)?.code ?? ursache?.code;
  if (code) tags.code = code;
  if (ursache?.constraint) tags.constraint = ursache.constraint;
  const digest = passt(event.extra?.digest, DIGEST) ?? kette.at(-1)?.digest;
  return {
    event_id: event.event_id,
    timestamp: event.timestamp,
    level: event.level,
    platform: event.platform,
    environment: event.environment,
    release: event.release,
    sdk: event.sdk,
    exception: values.length ? { values } : undefined,
    tags,
    extra: digest ? { digest } : {},
  };
}

type Integration = { name: string };
type Fabriken<I> = { httpIntegration: (o: { trackIncomingRequestsAsSessions: boolean }) => I; onUnhandledRejectionIntegration: (o: { mode: "none" }) => I };

/**
 * Integrationen für Sentry.init. SITZUNGSPAKETE gehen an beforeSend vorbei (mit gesetztem Nutzer stehen E-Mail und IP darin) und entstehen, sobald ein Release bekannt ist (SENTRY_RELEASE, GITHUB_SHA u. a.):
 * Prozess- und Anfrage-Sitzungen sind aus. Unbehandelte Ablehnungen: Modus "warn" (Standard) schriebe reason.stack samt Meldung als Text auf die Konsole.
 */
export function sentryIntegrationen<I extends Integration>(sentry: Fabriken<I>) {
  return (standard: I[]): I[] => [
    ...standard.filter((i) => !["ProcessSession", "Http", "OnUnhandledRejection"].includes(i.name)),
    sentry.httpIntegration({ trackIncomingRequestsAsSessions: false }),
    sentry.onUnhandledRejectionIntegration({ mode: "none" }),
  ];
}

type Umschlag = [unknown, [{ type?: string }, unknown][]];
type Transport = { send: (umschlag: never) => PromiseLike<object>; flush: (timeout?: number) => PromiseLike<boolean> };

/**
 * Letzte Schranke: NUR Pakete vom Typ "event" verlassen das Programm. Alles andere (check_in, feedback, attachment, session, Logs, Metriken, künftige Typen) geht an beforeSend vorbei und wird hier verworfen.
 */
export function nurEreignisse<O, T extends Transport>(erzeuge: (optionen: O) => T) {
  return (optionen: O) => {
    const innen = erzeuge(optionen);
    return {
      send: async (umschlag: Parameters<T["send"]>[0]): Promise<object> => {
        try {
          const [kopf, teile] = umschlag as unknown as Umschlag;
          const ereignisse = teile.filter(([k]) => k.type === "event");
          return ereignisse.length ? await innen.send([kopf, ereignisse] as never) : {};
        } catch {
          return {}; // im Zweifel nichts senden
        }
      },
      flush: (timeout?: number) => innen.flush(timeout),
    };
  };
}

/** Für Sentry.init: nie Standard-Personendaten, keine Breadcrumbs, jedes Ereignis durch die Allowlist. */
export const SENTRY_FILTER = {
  sendDefaultPii: false,
  includeLocalVariables: false,
  sendClientReports: false,
  enableLogs: false,
  enableMetrics: false,
  beforeBreadcrumb: () => null,
  // Der Typ des Sentry-Ereignisses ist weiter als die Allowlist: bewusst nur die oben genannten Felder. Wirft der Filter, würde Sentry ein internes Ereignis UNGEFILTERT senden: dann lieber gar keines.
  beforeSend: <E>(event: E, hint?: { originalException?: unknown }): E | null => {
    try {
      return filtereSentryEreignis(event as SentryEreignis, hint) as E;
    } catch {
      return null;
    }
  },
  beforeSendTransaction: () => null,
};
