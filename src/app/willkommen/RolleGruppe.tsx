"use client";

// Willkommen, Schritt „Dein Start“: Einstieg für neue Nutzer OHNE Einladungslink (Einstiegsweiche, drei Wege). Die Wahl wird NICHT am Nutzer gespeichert und geht nicht an den Server: sie steuert nur den
// Weg NACH dem Willkommen (das Rücksprungziel `next`):
//   „Ich wurde eingeladen“  -> Einladungslink einfügen und prüfen (Server-Aktion einladungslinkEinfuegenAction merkt die Absicht), danach zur Einladung und automatischer Beitritt;
//   „Ich werde selbst Captain“ -> nach dem Willkommen zu „Team gründen“ (mit Rückkehr zum ursprünglichen Ziel);
//   „Erst mal umschauen“    -> nichts erzwingen, das ursprüngliche Ziel; Hinweis: ohne Team gibt es keine Spiele.
import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import type { SchrittProps } from "@/components/ui/Assistent";
import { einladungslinkEinfuegenAction, type EinladungslinkErgebnis } from "@/server/einladung-absicht-actions";
import { WahlGruppe, type WahlOption } from "./WahlGruppe";
import { wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

export const ROLLE_OPTIONEN: readonly WahlOption[] = [
  ["eingeladen", "Ich wurde eingeladen"],
  ["captain", "Ich werde selbst Captain"],
  ["umschauen", "Erst mal umschauen"],
];

/** Rücksprungziel je Weg (rein, testbar): `basis` ist das ursprüngliche Ziel (?next= des Willkommens, sonst /app). */
export function naechsterWeg(rolle: string, basis: string, einladungToken?: string): string {
  if (rolle === "captain") return `/app/teams/neu?next=${encodeURIComponent(basis)}`;
  if (rolle === "eingeladen" && einladungToken) return `/einladung/${einladungToken}`;
  return basis;
}

function EinladungslinkPruefen({ p, look, locale }: { p: SchrittProps; look: boolean; locale: Locale }) {
  const id = useId();
  const [text, setText] = useState("");
  const [ergebnis, aktion, laeuft] = useActionState<EinladungslinkErgebnis | null, FormData>(einladungslinkEinfuegenAction, null);
  const basis = p.werte.nextBasis ?? "/app";
  const token = ergebnis?.ok ? ergebnis.token : undefined;
  const teamName = ergebnis?.ok ? ergebnis.teamName : undefined;
  // `setze` des Assistenten ist bei jedem Aufbau eine neue Funktion: die neueste merken, damit der Effekt nur bei einem neuen Ergebnis läuft (sonst Endlosschleife)
  const setzeRef = useRef(p.setze);
  useEffect(() => {
    setzeRef.current = p.setze;
  });

  // Ein geprüfter Link legt den Weg fest (Einladung mit automatischem Beitritt); ein neuer, ungültiger Versuch nimmt ihn zurück.
  useEffect(() => {
    setzeRef.current("einladungToken", token ?? "");
    setzeRef.current("einladungTeam", teamName ?? "");
    setzeRef.current("next", naechsterWeg("eingeladen", basis, token));
  }, [token, teamName, basis]);

  const pruefen = () => {
    if (text.trim() === "") return;
    const daten = new FormData();
    daten.set("text", text);
    startTransition(() => aktion(daten));
  };
  const meldung = (ergebnis && !ergebnis.ok ? ergebnis.error : undefined) ?? p.fehler.einladungslink;
  const fehler = meldung ? wk(locale, meldung) : undefined;
  return (
    <div className="space-y-2" data-testid="einladungslink-pruefen">
      <label htmlFor={`${id}-link`} className={look ? "lk-text lk-block" : "label"}>
        {wk(locale, "Einladungslink einfügen")}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={`${id}-link`}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // Enter prüft den Link, es geht nicht gleich weiter
              pruefen();
            }
          }}
          aria-invalid={fehler ? true : undefined}
          aria-describedby={fehler ? `${id}-fehler` : undefined}
          className={look ? "lk-eingabe min-w-0 flex-1" : "field min-w-0 flex-1"}
          placeholder="https://…/einladung/…"
          data-testid="einladungslink-eingabe-willkommen"
        />
        <button type="button" onClick={pruefen} disabled={laeuft || text.trim() === ""} className={look ? "lk-btn lk-btn-leise" : "btn btn-ghost"} data-testid="einladungslink-pruefen-knopf">
          {wk(locale, laeuft ? "Prüfe…" : "Link prüfen")}
        </button>
      </div>
      {ergebnis?.ok ? (
        <p role="status" className="text-sm font-semibold" data-testid="einladung-vorschau">
          {wk(locale, "Du trittst {team} ({stadt}) bei · {zahl} Spieler. Nach dem Einrichten geht es direkt dorthin.", { team: ergebnis.teamName, stadt: ergebnis.city, zahl: ergebnis.members })}
        </p>
      ) : null}
      {fehler ? (
        <p id={`${id}-fehler`} role="alert" className="error flex items-start gap-2 text-sm" data-testid="error-einladungslink">
          <span aria-hidden>⚠</span>
          <span>{fehler}</span>
        </p>
      ) : null}
    </div>
  );
}

export function RolleGruppe({ p, look, locale = "de" }: { p: SchrittProps; look: boolean; locale?: Locale }) {
  const rolle = p.werte.rolle ?? "";
  const basis = p.werte.nextBasis ?? "/app";
  const waehlen = (neu: string) => {
    p.setze("rolle", neu);
    p.setze("einladungToken", "");
    p.setze("einladungTeam", "");
    p.setze("next", naechsterWeg(neu, basis));
  };
  return (
    <div className="grid gap-4" data-testid="rolle-weiche">
      <WahlGruppe locale={locale} name="rolle" legende={wk(locale, "Wie möchtest du starten?")} hinweis={wk(locale, "Spiele und Turniere gibt es mit einem Team.")} optionen={ROLLE_OPTIONEN.map(([w, b]) => [w, wk(locale, b)] as const)} wert={rolle} onWahl={waehlen} fehler={p.fehler.rolle} look={look} breit />
      {rolle === "eingeladen" ? <EinladungslinkPruefen p={p} look={look} locale={locale} /> : null}
      {rolle === "captain" ? (
        <p className="text-sm text-muted" data-testid="rolle-captain-hinweis">
          {wk(locale, "Nach dem Einrichten gründest du dein Team und lädst deine Mitspieler per Link ein.")}
        </p>
      ) : null}
      {rolle === "umschauen" ? (
        <p className="text-sm text-muted" data-testid="rolle-umschauen-hinweis">
          {wk(locale, "Du kannst dich in Ruhe umsehen. Spiele und Turniere mit deinem Team gibt es erst, wenn du in einem Team bist; Team gründen oder einem Team beitreten kannst du jederzeit nachholen.")}
        </p>
      ) : null}
    </div>
  );
}
