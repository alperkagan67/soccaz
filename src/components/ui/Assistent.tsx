"use client";

// Schritt-für-Schritt-Ablauf auf EINER URL (Vertrag 013 Version 3, Abschnitt 4, AC-25/26): Fortschritt („Schritt 2 von 5“), Weiter und Zurück, ein Gedanke pro Schritt,
// Pflichtprüfung je Schritt mit Fehler am Feld, Entwurf bleibt in der Browser-Sitzung erhalten (sessionStorage, nie auf dem Server), Enter = Weiter,
// nach jedem Schrittwechsel springt der Fokus auf die Überschrift des Schritts. Keine neue Seite, kein `?schritt=`, keine Bewegung (Schrittwechsel ohne Animation).
//
// ACHTUNG Entwurf: Der Baustein speichert ALLE Feldwerte der Schritte im Klartext im sessionStorage des Browsers. Felder mit sensiblen Werten (Passwort, Zahlungsdaten,
// Zustimmungen/Einwilligungen, Ausweis- oder Kontodaten) MÜSSEN im Schritt unter `nichtSpeichern` stehen; sie landen dann nie im Entwurf (tests/unit/assistent.test.ts).
//
// Benutzung: `schritte` enthält Funktionen (`render`, `pruefe`) und gehört deshalb in eine Client-Komponente; nur `abschlussAction` darf eine Server-Aktion sein
// (Signatur wie bei `Form`: (vorher, formData) => ActionState; die Werte aller Felder gehen als FormData hinein, bestehende Aktionen bleiben nutzbar).
import { useEffect, useId, useMemo, useRef, useState, useTransition, type ChangeEvent, type ReactNode, type SyntheticEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";
import {
  entwurfSchluessel,
  fortschritt,
  istLetzterSchritt,
  leseEntwurf,
  schrittAusVerlauf,
  schrittStatus,
  serialisiereEntwurf,
  setzeWert,
  springeZuFehler,
  springeZurueckZu,
  startZustand,
  weiter,
  zurueck,
  type Fehler,
  type SchrittInfo,
  type Werte,
  type Zustand,
} from "@/lib/assistent";
import { IconHaken, IconKreuz, IconPfeilLinks, IconPfeilRechts } from "@/app/app/turniere/neu/assistent-look";
import { Button } from "./Button";

export type SchrittProps = {
  werte: Werte;
  fehler: Fehler;
  setze: (name: string, wert: string) => void;
  /** Eigenschaften für ein gesteuertes Eingabeelement: `<input {...feld("name")} />` (in `Field` einbetten). */
  feld: (name: string) => { name: string; value: string; onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void };
  /** Zurück zu einem früheren Schritt (Kennung), z. B. „Ändern“ in der Zusammenfassung. */
  geheZu?: (schrittId: string) => void;
};

export type AssistentSchritt = SchrittInfo & {
  titel: string;
  /** Kurzer Name für die Fortschrittsleiste im Look (z. B. „Teams“); ohne Angabe gilt `titel`. */
  kurz?: string;
  beschreibung?: ReactNode;
  render: (p: SchrittProps) => ReactNode;
  /** Pflichtprüfung dieses Schritts: Fehlertext je Feldname; leer = weiter erlaubt. Der Server prüft am Ende trotzdem alles. */
  pruefe?: (werte: Werte) => Fehler;
};

export type AssistentProps = {
  /** Kennung des Ablaufs (Entwurfsschlüssel), z. B. „halle-onboarding“. */
  id: string;
  /** Überschrift des Ablaufs (benennt den Bereich für Screenreader). */
  titel: string;
  schritte: readonly AssistentSchritt[];
  anfangswerte?: Werte;
  /** Beschriftung der Abschluss-Handlung im letzten Schritt, z. B. „Anfrage senden“. */
  abschlussLabel: string;
  /** Server-Aktion des Abschlusses (Name endet auf Action, wie Next es für Server-Aktionen als Prop verlangt). */
  abschlussAction: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** Inhalt nach erfolgreichem Abschluss (Standard: „Gespeichert.“). */
  erfolg?: ReactNode;
  /** Zurück im Browser geht einen Schritt zurück statt aus dem Ablauf (dieselbe Adresse, Einträge im Verlauf). Ohne diese Angabe bleibt der Verlauf unberührt. */
  browserZurueck?: boolean;
  /** Eigener Look (fokussiertes Layout: dunkel, Karten, Fortschrittsleiste; CSS in `turniere/neu/assistent-look.css`). Ohne Angabe bleibt die Darstellung unverändert. */
  look?: boolean;
  /** Nur mit `look`: Adresse für „Abbrechen“ oben rechts. */
  abbrechenHref?: string;
  /** Nur mit `look`: zusätzliche Klasse am Wurzelelement (z. B. eine Schriftvariable aus next/font). */
  klasse?: string;
  /** Nur mit `look`: Seitenfläche rechts (ab 900 px), die mit den Antworten wächst; rein ergänzend, für Screenreader ausgeblendet. */
  seite?: (p: SchrittProps) => ReactNode;
};

const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(DEFAULT_LOCALE, key, vars);

/** Next wirft für `redirect()` einen Fehler mit diesem Digest; er muss weiterlaufen. */
const istWeiterleitung = (e: unknown): boolean => typeof e === "object" && e !== null && String((e as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT");

function alleFehler(schritte: readonly AssistentSchritt[], werte: Werte): Fehler {
  const fehler: Record<string, string> = {};
  for (const s of schritte) Object.assign(fehler, s.pruefe?.(werte) ?? {});
  return fehler;
}

export function Assistent({ id, titel, schritte, anfangswerte, abschlussLabel, abschlussAction, erfolg, browserZurueck = false, look = false, abbrechenHref, klasse = "", seite }: AssistentProps) {
  const uid = useId();
  const [z, setZ] = useState<Zustand>(() => startZustand(anfangswerte ?? {}));
  const [bereit, setBereit] = useState(false); // erst nach dem Lesen des Entwurfs wird geschrieben (sonst überschreibt der leere Start den Entwurf)
  const [fertig, setFertig] = useState(false);
  const [allgemein, setAllgemein] = useState<string | undefined>();
  const [fokusUeberschrift, setFokusUeberschrift] = useState(0);
  const [fokusFehler, setFokusFehler] = useState(0);
  const [pending, startTransition] = useTransition();
  const ueberschrift = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fertigRef = useRef<HTMLDivElement>(null);
  const zRef = useRef(z);
  useEffect(() => {
    zRef.current = z; // aktueller Zustand für die Schreibzugriffe nach dem Abschluss (die Klick-Closure kennt nur den Stand beim Absenden)
  }, [z]);

  const infos = useMemo<readonly SchrittInfo[]>(() => schritte.map((s) => ({ id: s.id, felder: s.felder, nichtSpeichern: s.nichtSpeichern })), [schritte]);
  const infosRef = useRef(infos);
  useEffect(() => {
    infosRef.current = infos; // vor den Effekten unten, damit Lesen und Schreiben des Entwurfs die aktuellen Schritte kennen
  }, [infos]);
  // Rückfall für Browser ohne :has(): Kopf, Fuß und Navigation weg über ein Attribut am body (nur solange der Assistent steht)
  // Wichtig: Next hält die vorherige Seite beim Wegnavigieren versteckt im Dokument (Activity); die Effekt-Aufräumung läuft dann trotzdem. Darum trägt der Abschnitt ein
  // Ende-Zeichen (`data-fokus-ende`), und das CSS blendet Kopf, Fuß und Navigation nur aus, solange ein Abschnitt OHNE dieses Zeichen im Dokument steht.
  const lookRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!look) return;
    const abschnitt = lookRef.current;
    abschnitt?.removeAttribute("data-fokus-ende");
    document.body.setAttribute("data-fokus-layout", "");
    return () => {
      abschnitt?.setAttribute("data-fokus-ende", "");
      document.body.removeAttribute("data-fokus-layout");
    };
  }, [look, fertig]);
  const key = entwurfSchluessel(id);
  const anzahl = schritte.length;
  const aktuell = schritte[Math.min(z.schritt, anzahl - 1)];
  const letzter = istLetzterSchritt(z, anzahl);
  const { n, m } = fortschritt(z, anzahl);
  // Richtung des letzten Schrittwechsels (nur für die Bewegung im Look): vor = von rechts, zurück = von links
  const [letzterSchritt, setLetzterSchritt] = useState(z.schritt);
  const [richtung, setRichtung] = useState<"vor" | "zurueck">("vor");
  if (letzterSchritt !== z.schritt) {
    setRichtung(z.schritt > letzterSchritt ? "vor" : "zurueck");
    setLetzterSchritt(z.schritt);
  }

  // Entwurf lesen (nach dem Mount, kein Unterschied zwischen Server- und Browser-Markup)
  useEffect(() => {
    try {
      const entwurf = leseEntwurf(window.sessionStorage.getItem(key), infosRef.current);
      if (entwurf) setZ((alt) => ({ ...alt, schritt: entwurf.schritt, werte: { ...alt.werte, ...entwurf.werte } }));
    } catch {
      /* sessionStorage nicht verfügbar (privater Modus): der Ablauf läuft ohne Entwurf weiter */
    }
    setBereit(true);
  }, [key]);

  // Entwurf schreiben
  useEffect(() => {
    if (!bereit || fertig) return;
    try {
      window.sessionStorage.setItem(key, serialisiereEntwurf(z, infosRef.current));
    } catch {
      /* siehe oben */
    }
  }, [bereit, fertig, key, z]);

  // Browser-Verlauf (nur auf Wunsch): jeder Schritt bekommt einen Eintrag mit derselben Adresse; `verlauf` merkt sich, für welchen Schritt der aktuelle Eintrag steht
  const verlauf = useRef<number | null>(null);
  useEffect(() => {
    if (!browserZurueck || !bereit) return;
    if (verlauf.current === null) {
      const vorhanden = schrittAusVerlauf(window.history.state, id, anzahl);
      if (vorhanden === null) window.history.replaceState({ ...window.history.state, assistent: { id, schritt: 0 } }, "");
      verlauf.current = vorhanden ?? 0;
    }
    if (z.schritt > verlauf.current) {
      for (let schritt = verlauf.current + 1; schritt <= z.schritt; schritt++) window.history.pushState({ assistent: { id, schritt } }, "");
    } else if (z.schritt < verlauf.current) {
      window.history.go(z.schritt - verlauf.current);
    }
    verlauf.current = z.schritt;
  }, [browserZurueck, bereit, id, anzahl, z.schritt]);
  useEffect(() => {
    if (!browserZurueck) return;
    const beiRueckkehr = (e: PopStateEvent) => {
      const schritt = schrittAusVerlauf(e.state, id, anzahl);
      if (schritt === null) return;
      verlauf.current = schritt;
      if (schritt === zRef.current.schritt) return; // von uns selbst ausgelöst (Zurück-Knopf, Ändern, Fehlersprung): Fokus bleibt
      setZ((alt) => ({ ...alt, schritt, fehler: {} }));
      setFokusUeberschrift((x) => x + 1);
    };
    window.addEventListener("popstate", beiRueckkehr);
    return () => window.removeEventListener("popstate", beiRueckkehr);
  }, [browserZurueck, id, anzahl]);

  // Fokus: Überschrift des neuen Schritts (nur nach Weiter/Zurück, nie beim ersten Laden), erstes fehlerhaftes Feld nach einem Fehler
  useEffect(() => {
    if (fokusUeberschrift > 0) ueberschrift.current?.focus();
  }, [fokusUeberschrift]);
  useEffect(() => {
    if (fokusFehler <= 0) return;
    // Das ERSTE Element, das den Fokus wirklich annimmt: eine Gruppe (fieldset mit aria-invalid) ist nicht fokussierbar, dann zählt ihr erstes Radio (data-fehler-fokus).
    for (const el of formRef.current?.querySelectorAll<HTMLElement>('[aria-invalid="true"], [data-fehler-fokus]') ?? []) {
      el.focus();
      if (document.activeElement === el) break;
    }
  }, [fokusFehler]);

  useEffect(() => {
    if (fertig) fertigRef.current?.focus(); // der fokussierte Knopf ist weg: der Fokus geht auf die Meldung, Screenreader lesen sie vor
  }, [fertig]);

  const setze = (name: string, wert: string) => setZ((alt) => setzeWert(alt, name, wert));
  const feld: SchrittProps["feld"] = (name) => ({ name, value: z.werte[name] ?? "", onChange: (e) => setze(name, e.target.value) });
  const geheZu = (schrittId: string) => {
    setZ((alt) => springeZurueckZu(alt, schritte.findIndex((s) => s.id === schrittId)));
    setFokusUeberschrift((x) => x + 1);
  };

  const entwurfLoeschen = () => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* siehe oben */
    }
  };

  const abschliessen = () => {
    const fehler = alleFehler(schritte, z.werte);
    if (Object.keys(fehler).length > 0) {
      setZ((alt) => springeZuFehler(alt, infos, fehler));
      setFokusUeberschrift((x) => x + 1);
      setFokusFehler((x) => x + 1);
      return;
    }
    const daten = new FormData();
    for (const s of schritte) for (const name of s.felder) daten.set(name, z.werte[name] ?? "");
    setAllgemein(undefined);
    entwurfLoeschen(); // bei Erfolg oder Weiterleitung bleibt kein alter Entwurf liegen; bei einem Fehler schreibt der Effekt ihn wieder
    startTransition(async () => {
      let antwort: ActionState;
      try {
        antwort = await abschlussAction(undefined, daten);
      } catch (fehler) {
        if (istWeiterleitung(fehler)) throw fehler; // eine Weiterleitung der Aktion ist kein Fehler
        // Ausnahme (z. B. Netzwerkfehler): nichts ist verloren, der Entwurf wird wieder geschrieben und der Nutzer sieht eine Meldung
        setAllgemein(t("ui.confirmFailed"));
        try {
          window.sessionStorage.setItem(key, serialisiereEntwurf(zRef.current, infos));
        } catch {
          /* siehe oben */
        }
        return;
      }
      if (!antwort?.error && !antwort?.fieldErrors) {
        entwurfLoeschen(); // sicher weg, auch wenn zwischenzeitlich geschrieben wurde
        setFertig(true);
        return;
      }
      setAllgemein(antwort.error);
      setZ((alt) => springeZuFehler(alt, infos, antwort.fieldErrors ?? {}));
      setFokusFehler((x) => x + 1);
      try {
        window.sessionStorage.setItem(key, serialisiereEntwurf(zRef.current, infos));
      } catch {
        /* siehe oben */
      }
    });
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault(); // Enter und der Knopf laufen hier zusammen: im letzten Schritt Abschluss, sonst Weiter
    if (pending || !bereit) return;
    if (letzter) {
      abschliessen();
      return;
    }
    const fehler = aktuell.pruefe?.(z.werte) ?? {};
    setZ((alt) => weiter(alt, anzahl, fehler));
    if (Object.keys(fehler).length > 0) setFokusFehler((x) => x + 1);
    else setFokusUeberschrift((x) => x + 1);
  };

  const statusText = { erledigt: t("ui.assistent.stepDone"), aktuell: t("ui.assistent.stepCurrent"), offen: t("ui.assistent.stepOpen") } as const;

  if (fertig && look) {
    return (
      <section aria-labelledby={`${uid}-titel`} ref={lookRef} className={`assistent-look ${klasse}`} data-fokus-layout>
        <div className="ak-spalte ak-buehne">
          <h2 id={`${uid}-titel`} className="ak-titel">
            {titel}
          </h2>
          <div ref={fertigRef} tabIndex={-1} role="status" className="ak-text" data-testid="assistent-fertig">
            {erfolg ?? t("ui.saved")}
          </div>
        </div>
      </section>
    );
  }

  if (fertig) {
    return (
      <section aria-labelledby={`${uid}-titel`} className="space-y-3">
        <h2 id={`${uid}-titel`} className="text-xl font-semibold">
          {titel}
        </h2>
        <div ref={fertigRef} tabIndex={-1} role="status" className="outline-none ui-focus" data-testid="assistent-fertig">
          {erfolg ?? t("ui.saved")}
        </div>
      </section>
    );
  }

  if (look) {
    return (
      <section aria-labelledby={`${uid}-titel`} ref={lookRef} className={`assistent-look ${klasse}`} data-fokus-layout data-testid="assistent" data-schritt={z.schritt + 1}>
        <div className="ak-kopf">
          <div className="ak-spalte ak-weit">
            <div className="ak-kopfzeile">
              <span className="ak-markenzeile">
                <Image src="/brand/socca-logo.jpeg" alt="Socaz" width={80} height={80} className="ak-logo" priority />
                <span className="ak-marke" aria-hidden>
                  SOCAZ
                </span>
              </span>
              {abbrechenHref && (
                <Link href={abbrechenHref} className="ak-abbrechen" data-testid="assistent-abbrechen">
                  <IconKreuz />
                  Abbrechen
                </Link>
              )}
            </div>
            <h1 id={`${uid}-titel`} className="sr-only" data-testid="assistent-titel">
              {titel}
            </h1>
            <ol aria-label={t("ui.assistent.steps")} className="ak-fortschritt">
              {schritte.map((s, i) => {
                const status = schrittStatus(z, i);
                return (
                  <li key={s.id} aria-current={status === "aktuell" ? "step" : undefined} data-status={status} data-testid={`assistent-punkt-${s.id}`} className="ak-punkt">
                    <span className="ak-balken" aria-hidden />
                    <span className="ak-punkt-text" aria-hidden>
                      <span className="ak-punkt-haken">
                        <IconHaken />
                      </span>
                      {s.kurz ?? s.titel}
                    </span>
                    <span className="sr-only">
                      {s.kurz ?? s.titel} ({statusText[status]})
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="ak-schritttext" data-testid="assistent-fortschritt">
              {t("ui.assistent.progress", { n, m })} <span>· {aktuell.kurz ?? aktuell.titel}</span>
            </p>
          </div>
        </div>
        {/* Klick vor der Hydration: wie unten, das Formular hat nur onSubmit; bis `bereit` ist alles gesperrt (fail-sicher). */}
        <div className="ak-raum">
        <form ref={formRef} onSubmit={onSubmit} noValidate aria-busy={!bereit || undefined} className="ak-raum-form" data-testid={`assistent-form-${aktuell.id}`}>
          {!bereit && (
            <p className="sr-only" role="status" data-testid="assistent-laedt">
              {t("ui.assistent.loading")}
            </p>
          )}
          <noscript>
            <p className="ak-spalte ak-hinweis" data-testid="assistent-noscript">
              {t("ui.assistent.noscript")} <a href="/kontakt">{t("ui.assistent.noscriptLink")}</a>
            </p>
          </noscript>
          <div className="ak-spalte ak-buehne" key={z.schritt} data-richtung={richtung}>
            <div>
              <h2 ref={ueberschrift} tabIndex={-1} className="ak-titel" data-testid="assistent-ueberschrift">
                {aktuell.titel}
              </h2>
              {aktuell.beschreibung && <div className="ak-text">{aktuell.beschreibung}</div>}
            </div>
            <fieldset disabled={pending || !bereit} className="m-0 min-w-0 border-0 p-0" data-testid="assistent-felder">
              {aktuell.render({ werte: z.werte, fehler: z.fehler, setze, feld, geheZu })}
            </fieldset>
            {Object.keys(z.fehler).length > 1 && <p className="ak-fehler">{t("ui.checkFields")}</p>}
            {allgemein && (
              <p className="ak-fehler" role="alert">
                {allgemein}
              </p>
            )}
          </div>
          <div className="ak-aktionen">
            <div className="ak-spalte ak-aktionen-reihe">
              {z.schritt > 0 && (
                <button
                  type="button"
                  className="ak-btn ak-btn-leise"
                  disabled={pending || !bereit}
                  data-testid="assistent-zurueck"
                  onClick={() => {
                    setZ((alt) => zurueck(alt));
                    setFokusUeberschrift((x) => x + 1);
                  }}
                >
                  <IconPfeilLinks />
                  {t("ui.assistent.back")}
                </button>
              )}
              <button
                type="submit"
                className="ak-btn ak-btn-haupt"
                disabled={!bereit}
                aria-disabled={pending || undefined}
                aria-busy={pending || undefined}
                data-testid={letzter ? "assistent-abschluss" : "assistent-weiter"}
              >
                {pending ? t("ui.pending") : letzter ? abschlussLabel : t("ui.assistent.next")}
                {!pending && !letzter && <IconPfeilRechts />}
              </button>
            </div>
          </div>
        </form>
        {seite && (
          <aside className="ak-seite" aria-hidden data-testid="assistent-seite">
            {seite({ werte: z.werte, fehler: z.fehler, setze, feld, geheZu })}
          </aside>
        )}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${uid}-titel`} className="space-y-4" data-testid="assistent" data-schritt={z.schritt + 1}>
      <p id={`${uid}-titel`} className="text-sm font-semibold text-muted">
        {titel}
      </p>
      <p className="text-sm text-muted" data-testid="assistent-fortschritt">
        {t("ui.assistent.progress", { n, m })}
      </p>
      <ol aria-label={t("ui.assistent.steps")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {schritte.map((s, i) => {
          const status = schrittStatus(z, i);
          return (
            <li key={s.id} aria-current={status === "aktuell" ? "step" : undefined} data-testid={`assistent-punkt-${s.id}`} className={status === "aktuell" ? "font-semibold text-ink" : "text-muted"}>
              <span aria-hidden>{status === "erledigt" ? "✓" : i + 1}</span>{" "}
              <span>{s.kurz ?? s.titel}</span>
              <span className="sr-only"> ({statusText[status]})</span>
            </li>
          );
        })}
      </ol>
      {/* Klick vor der Hydration (Backlog 224): das Formular hat nur onSubmit und KEIN action. Bis der Baustein im Browser aktiv ist (`bereit`), sind Felder und Knöpfe GESPERRT (SSR-Standard, nicht erst per Effekt); so kann nichts nativ als GET abgeschickt werden (sonst stünden Eingaben, z. B. das Geburtsdatum, in der Adresse). Bleibt JavaScript aus oder scheitert die Hydration, bleibt es gesperrt (fail-sicher) und der noscript-Hinweis nennt den Weg. */}
      <form ref={formRef} onSubmit={onSubmit} noValidate aria-busy={!bereit || undefined} className="space-y-4" data-testid={`assistent-form-${aktuell.id}`}>
        {!bereit && (
          <p className="sr-only" role="status" data-testid="assistent-laedt">
            {t("ui.assistent.loading")}
          </p>
        )}
        <noscript>
          <p className="text-sm font-semibold" data-testid="assistent-noscript">
            {t("ui.assistent.noscript")}{" "}
            <a href="/kontakt" className="underline">
              {t("ui.assistent.noscriptLink")}
            </a>
          </p>
        </noscript>
        <h2 ref={ueberschrift} tabIndex={-1} className="text-xl font-semibold outline-none ui-focus" data-testid="assistent-ueberschrift">
          {aktuell.titel}
        </h2>
        {aktuell.beschreibung && <div className="text-sm text-muted">{aktuell.beschreibung}</div>}
        <fieldset disabled={pending || !bereit} className="m-0 min-w-0 space-y-4 border-0 p-0" data-testid="assistent-felder">
          {aktuell.render({ werte: z.werte, fehler: z.fehler, setze, feld, geheZu })}
        </fieldset>
        {Object.keys(z.fehler).length > 0 && <p className="text-sm font-semibold">{t("ui.checkFields")}</p>}
        {allgemein && (
          <p className="error" role="alert">
            {allgemein}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {z.schritt > 0 && (
            <Button
              variant="secondary"
              disabled={pending || !bereit}
              data-testid="assistent-zurueck"
              onClick={() => {
                setZ((alt) => zurueck(alt));
                setFokusUeberschrift((x) => x + 1);
              }}
            >
              {t("ui.assistent.back")}
            </Button>
          )}
          <Button type="submit" variant="primary" pending={pending} disabled={!bereit} data-testid={letzter ? "assistent-abschluss" : "assistent-weiter"}>
            {letzter ? abschlussLabel : t("ui.assistent.next")}
          </Button>
        </div>
      </form>
    </section>
  );
}
