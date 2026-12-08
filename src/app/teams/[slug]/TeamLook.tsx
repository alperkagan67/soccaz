import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { LookStatus } from "@/components/look/LookBausteine";
import { TierChip } from "@/components/TierChip";
import { ratedCard, type PlayerCardData } from "@/lib/player-card";
import { colorByKey, effectiveColorKey } from "@/lib/team-color";
import { formatDate } from "@/lib/time";

// Paket 5b-1a: Kopf der Teamseite im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: alle Daten kommen aus der Seite (dieselben wie bisher), nichts wird hier geladen.
// Aufbau wie der Kopf der Seiten im Look: Titel, Zusatzangabe, Stand-Karte mit EINER Hauptaktion je Rolle. Die Teamfarbe erscheint nur als Randakzent der Stand-Karte (eine Farbe aus der geprüften Palette, nie ein Feld).

export type TeamRolle = "captain" | "member" | "user" | "guest";
const ROLLE_TEXT: Record<TeamRolle, string> = { captain: "Du bist Captain", member: "Du bist im Team", user: "Angemeldet", guest: "Gast" };

export type TeamKopfDaten = { name: string; slug: string; city: string; strength: number; createdAt: Date; color: string | null; isVerified: boolean; bio: string | null; logoUrl: string | null };

/** Bestätigung nach dem Beitritt („Du bist jetzt im Team …“): Statuskarte, `role="status"`, kein Fokusraub. Der Parameter ist nur Anzeige, der Beitritt selbst ist die Server-Aktion. */
export function BeitrittBanner({ text, rueckweg }: { text: string; rueckweg?: { href: string; label: string; text: string } }) {
  return (
    <section role="status" className="lk-karte lk-banner" data-testid="team-beigetreten">
      <LookStatus ton="ok" label="Beigetreten" />
      <p className="lk-banner-text">{text}</p>
      {rueckweg ? (
        <>
          <p className="lk-text" data-testid="team-spiele-captain">{rueckweg.text}</p>
          <Link href={rueckweg.href} className="lk-textlink" data-testid="team-rueckweg">{rueckweg.label}</Link>
        </>
      ) : null}
    </section>
  );
}

export function TeamKopf({
  team,
  rolle,
  anzahl,
  form,
  aktion,
  weitere,
  extra,
}: {
  team: TeamKopfDaten;
  rolle: TeamRolle;
  anzahl: number;
  form: ReactNode;
  /** DIE Hauptaktion dieser Rolle (höchstens eine). */
  aktion?: { label: string; href: string };
  /** Sekundäre Textlinks (zum Beispiel „Mitspieler einladen“). */
  weitere?: { label: string; href: string }[];
  /** Eigene Bedienelemente der Seite (zum Beispiel „Herausfordern“), die selbst die Hauptaktion sind. */
  extra?: ReactNode;
}) {
  const farbe = colorByKey(effectiveColorKey(team.color, team.slug))?.hex;
  return (
    <header className="lk-kopf space-y-3" data-testid="team-kopf">
      <div className="space-y-1">
        {team.logoUrl ? <Image src={team.logoUrl} alt={`Logo von ${team.name}`} width={72} height={72} unoptimized className="mb-2 size-[72px] rounded-xl object-cover" /> : null}
        <h1 className="lk-seitentitel lk-anzeige">{team.name}</h1>
        <p className="lk-text">
          {team.city} · Spielstärke {team.strength} von 5 · gegründet {formatDate(team.createdAt)}
        </p>
      </div>
      <section
        aria-label="Dein Stand im Team"
        data-testid="page-stand"
        className={`lk-karte lk-stand space-y-3 lk-teamrand${aktion || extra ? " lk-stand-haupt" : ""}`}
        style={farbe ? ({ "--team-rand": farbe } as CSSProperties) : undefined}
      >
        <div className="lk-reihe">
          <span className="lk-pille" data-testid="team-rolle">{ROLLE_TEXT[rolle]}</span>
          <span className="lk-pille">{anzahl} Spieler</span>
          {team.isVerified ? <LookStatus ton="info" label="Verifiziert" /> : null}
        </div>
        {team.bio ? <p className="lk-text whitespace-pre-line" data-testid="bio">{team.bio}</p> : null}
        {form ? <div className="lk-form"><span className="lk-text">Form der letzten Spiele (S Sieg, U Remis, N Niederlage)</span>{form}</div> : null}
        {aktion ? (
          <div data-testid="page-action">
            <Link href={aktion.href} className="lk-btn lk-btn-haupt">{aktion.label}</Link>
          </div>
        ) : null}
        {extra ? <div data-testid="team-challenge-look">{extra}</div> : null}
        {weitere && weitere.length > 0 ? (
          <div className="lk-textlinks">
            {weitere.map((w) => (
              <Link key={w.href + w.label} href={w.href} className="lk-textlink">{w.label}</Link>
            ))}
          </div>
        ) : null}
      </section>
    </header>
  );
}

// ---- Paket 5b-1b: Statistik-Karten, Torjäger, Kader-Zeilen, leere Zustände (alles Darstellung; Daten und Sichtbarkeit entscheidet die Seite wie bisher) ----

/** Zwei Spalten ab 1024 px (links Kopf, Aktion, Zahlen; rechts Spiele, Kader, Kommentare); darunter eine Spalte. Ohne Look (aktiv = false) erzeugt sie KEIN Element, der bisherige Aufbau bleibt Zeichen für Zeichen. */
export function Spalte({ aktiv, children }: { aktiv: boolean; children: ReactNode }) {
  return aktiv ? <div className="lk-teamspalte space-y-6">{children}</div> : <>{children}</>;
}

export function StatKarten({ items, label, betont }: { items: { label: string; value: string | number; hint?: string }[]; label: string; betont?: string }) {
  return (
    <section aria-label={label} className="lk-teamzahlen" data-testid={`lk-zahlen-${label.toLowerCase()}`}>
      {items.map((i) => (
        <div key={i.label} className={i.label === betont ? "lk-karte lk-teamzahl lk-teamzahl-betont" : "lk-karte lk-teamzahl"}>
          <span className="lk-zahlen-wert">{i.value}</span>
          <span className="lk-text">{i.label}</span>
          {i.hint ? <span className="lk-text lk-teamzahl-hinweis">{i.hint}</span> : null}
        </div>
      ))}
    </section>
  );
}

/** Torjäger: dieselbe Sichtbarkeit wie `TopScorers` (nur die Sicht „member“, sonst nichts). */
export function Torjaeger({ scorers, sichtbar }: { scorers: { id: string; name: string; profilOffen: boolean; goals: number }[]; sichtbar: boolean }) {
  if (!sichtbar || scorers.length === 0) return null;
  return (
    <section className="space-y-2" aria-label="Torjäger" data-testid="top-scorers">
      <h2 className="lk-abschnitt">Torjäger</h2>
      <ol className="lk-liste">
        {scorers.map((s, i) => (
          <li key={s.id} className="lk-karte lk-kaderzeile">
            {s.profilOffen ? (
              <Link href={`/spieler/${s.id}`} className="lk-kaderlink">
                <span className="lk-kader-nr" aria-hidden>{i + 1}.</span>
                <span className="lk-kader-name">{s.name}</span>
              </Link>
            ) : (
              <span className="lk-kaderlink" data-testid="scorer-ohne-link">
                <span className="lk-kader-nr" aria-hidden>{i + 1}.</span>
                <span className="lk-kader-name">{s.name}</span>
              </span>
            )}
            <span className="lk-kader-wert">{s.goals} {s.goals === 1 ? "Tor" : "Tore"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Anzeigebeschriftung aus der einen Quelle (src/lib/position-anzeige.ts); gespeichert bleibt Torwart/Angriff. */
import { positionAnzeige } from "@/lib/position-anzeige";
export { positionAnzeige };

/** Kaderzeile im Look: bekommt NUR das schon gefilterte Kartenobjekt (`playerCardFor`) und entscheidet nichts nach Rolle, wie `PlayerRow`. */
export function KaderZeile({ data, href, profi, captain, kontrolle }: { data: PlayerCardData; href?: string; profi?: boolean; captain?: boolean; kontrolle?: ReactNode }) {
  const rated = ratedCard(data);
  const initials = typeof (data as { initials?: unknown } | null)?.initials === "string" ? (data as { initials: string }).initials : "?";
  const name = rated?.kind === "full" ? rated.name : null;
  const inhalt = (
    <>
      {rated?.kind === "nameless" ? null : (
        <span aria-hidden="true" className="lk-kader-bild">{initials}</span>
      )}
      <span className="lk-kader-text">
        <span className="lk-kader-namenzeile">
          <span data-testid="player-row-name" className="lk-kader-name">{rated ? name ?? "Spieler" : initials}</span>
          {captain ? <span className="lk-pille">Captain</span> : null}
          {profi ? <span className="lk-pille">Profi</span> : null}
        </span>
        {rated ? <span data-testid="player-row-position" className="lk-kader-meta">{rated.position ? positionAnzeige(rated.position) : "Position offen"}</span> : null}
      </span>
    </>
  );
  return (
    <div data-testid="player-row" data-kind={rated ? rated.kind : "neutral"} className="lk-karte lk-kaderzeile">
      {href && name ? <Link href={href} className="lk-kaderlink">{inhalt}</Link> : <span className="lk-kaderlink">{inhalt}</span>}
      <span className="lk-kader-rechts">
        {rated ? (
          <>
            <span className="lk-kader-wert"><span className="sr-only">Wertung </span><span data-testid="player-row-rating">{rated.rating}</span></span>
            <TierChip tier={rated.tier} />
          </>
        ) : null}
      </span>
      {kontrolle ? <div className="lk-kader-kontrolle">{kontrolle}</div> : null}
    </div>
  );
}
