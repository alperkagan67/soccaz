import Link from "next/link";
import { Suspense } from "react";
import { LookFuss } from "@/components/look/LookFuss";
import { LookMeldung } from "@/components/look/LookBausteine";
import type { getInvitePreview } from "@/server/teams";
import { JoinForm } from "./JoinForm";

type Vorschau = Awaited<ReturnType<typeof getInvitePreview>>;

/** Initialen für das Wappen: die ersten Buchstaben der ersten zwei Wörter („FC Lichtblick“ = FL), sonst die ersten zwei Zeichen. */
const initialen = (name: string): string => {
  const woerter = name.trim().split(/\s+/).filter(Boolean);
  const roh = woerter.length >= 2 ? woerter[0][0] + woerter[1][0] : name.trim().slice(0, 2);
  return roh.toUpperCase();
};

/**
 * Einladungsseite im neuen Look (Schalter look_start_enabled). Dieselben Zustände und Wörter wie die bisherige Seite: ungültig, abgelaufen, gültig als Gast, gültig angemeldet.
 * Eine Hauptaktion je Zustand: Gast „Anmelden und beitreten“, angemeldet „Team beitreten“. Der Weg für Neulinge (anmelden, einrichten, beitreten) steht als ruhige Zeile darunter.
 */
export function EinladungLook({ vorschau, token, angemeldet }: { vorschau: Vorschau; token: string; angemeldet: boolean }) {
  let inhalt;
  if (vorschau.status === "invalid") {
    inhalt = <LookMeldung art="error" ueberschrift titel="Link ungültig" grund="Diesen Einladungslink gibt es nicht. Bitte frag den Captain nach einem neuen." aktion={{ label: "Zur Startseite", href: "/" }} />;
  } else if (vorschau.status === "expired") {
    inhalt = <LookMeldung art="error" ueberschrift titel="Link abgelaufen" grund={`Die Einladung für ${vorschau.team.teamName} ist abgelaufen. Bitte den Captain um einen neuen Link.`} aktion={{ label: "Zur Startseite", href: "/" }} />;
  } else {
    const { team, members } = vorschau;
    inhalt = (
      <section className="lk-karte lk-stand lk-stand-haupt space-y-3" data-testid="einladung-karte">
        <div className="lk-wappenzeile">
          <span className="lk-wappen lk-anzeige" aria-hidden>{initialen(team.teamName)}</span>
          <p className="lk-text">Du wurdest eingeladen zu</p>
        </div>
        <h1 className="lk-seitentitel lk-anzeige">{team.teamName}</h1>
        <p className="lk-text">{team.city} · {members} {members === 1 ? "Spieler" : "Spieler"} im Kader</p>
        {angemeldet ? (
          <JoinForm token={token} knopfClassName="lk-btn lk-btn-haupt" fehlerClassName="lk-fehler" />
        ) : (
          <>
            <div>
              <Link href={`/anmelden?next=${encodeURIComponent(`/einladung/${token}`)}`} className="lk-btn lk-btn-haupt">
                Anmelden und beitreten
              </Link>
            </div>
            <p className="lk-text" data-testid="invite-steps">So geht es weiter: anmelden, in wenigen Schritten einrichten (Name, Stadt, Position, Geburtsdatum), danach trittst du dem Team bei.</p>
          </>
        )}
      </section>
    );
  }
  return (
    <div className="space-y-6" data-look-einladung>
      <div className="lk-schmal">{inhalt}</div>
      <Suspense fallback={null}>
        <LookFuss kompakt />
      </Suspense>
    </div>
  );
}
