import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { vornameInitial } from "@/lib/lobby-namen";
import { formatDateTime } from "@/lib/time";
import { mindestJeTeam } from "@/lib/lobby-rules";
import { getGameInvitePreview, joinPrivateGame } from "@/server/privategame";
import { myAdminTeams } from "@/server/requests";
import { getCurrentUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { EinladungslinkFeld } from "@/app/einladung/EinladungslinkFeld";
import { GegnerAnnehmen } from "./GegnerAnnehmen";
import { DomainError } from "@/server/teams";

export const metadata: Metadata = { title: "Einladung zum Spiel", robots: { index: false } };

/** Einladungslink zu einem Privatspiel (AC-17, Entscheid t2q 2026-11-24: Gäste sehen den Veranstalter nur als "Vorname + Initial", nie Nachname, Link oder Foto; Angemeldete werden direkt ins Spiel geleitet und sehen diese Seite nicht): Angemeldete landen direkt im Spiel, Gäste melden sich an oder registrieren sich und kommen danach hierher zurück. */
export default async function GameInvitePage({ params }: PageProps<"/spiel/[token]">) {
  const { token } = await params;
  const imLook = await lookAn(); // Neuer Look (Schalter look_start_enabled, Standard AUS): nur Gestaltung per Attribut, Inhalt, Links und Aktionen sind unverändert; der Token landet in keinem Attribut
  const [preview, user] = await Promise.all([getGameInvitePreview(token), getCurrentUser()]);
  if (user && !user.onboardedAt) redirect(`/willkommen?next=${encodeURIComponent(`/spiel/${token}`)}`);

  if (preview.status !== "valid") {
    const text = preview.status === "expired" ? "Dieser Einladungslink ist abgelaufen. Bitte den Veranstalter um einen neuen." : preview.status === "cancelled" ? "Dieses Spiel wurde abgesagt." : "Dieser Einladungslink ist ungültig oder wurde zurückgezogen. Bitte den Veranstalter um einen neuen.";
    return <Notice title="Einladung nicht gültig" text={text} />;
  }
  const { game, players } = preview;

  // Neues Spiel (Team-Pflicht): der Link geht an den Captain des Gegners; Einzelspieler treten nicht mehr per Link bei (nur Altspiele, unten)
  if (preview.art !== "alt") {
    if (preview.art === "gegnerDa") return <Notice title="Spiel hat schon einen Gegner" text="Dieses Spiel hat schon einen Gegner. Bitte den Veranstalter um einen neuen Link, falls dein Team mitspielen soll." />;
    const mindest = mindestJeTeam({ kind: "private", maxPlayers: game.maxPlayers });
    const meine = user ? await myAdminTeams(user.id) : [];
    return (
      <section className="mx-auto mt-8 max-w-sm space-y-4 text-center" data-testid="game-invite-page" {...(imLook ? { "data-einladungsseite": "" } : {})}>
        <p className="text-sm text-muted" data-testid="game-organizer">{preview.heimTeam} sucht einen Gegner für ein Privatspiel</p>
        <h1 className="text-3xl font-bold">Spiel #{game.number}</h1>
        <p className="text-muted">
          {formatDateTime(game.startsAt)} Uhr · {game.durationMin} Minuten{game.venueText ? ` · ${game.venueText}` : ""}
        </p>
        <p className="text-sm text-muted">{game.maxPlayers ?? 10} Spieler, je Team {Math.floor((game.maxPlayers ?? 10) / 2)}</p>
        {!user ? (
          <Link href={`/anmelden?next=${encodeURIComponent(`/spiel/${token}`)}`} className="btn btn-primary w-full">Anmelden und Spiel annehmen</Link>
        ) : meine.length === 0 ? (
          <div className="card space-y-2 text-left" data-testid="gegner-kein-team">
            <p className="text-sm">Ein Spiel nimmt der Captain eines Teams an. Du hast noch kein Team, bei dem du Captain bist. Zwei Wege:</p>
            <Link href={`/app/teams/neu?next=${encodeURIComponent(`/spiel/${token}`)}`} className="btn btn-primary w-full">Eigenes Team gründen (du wirst Captain)</Link>
            <EinladungslinkFeld zurueck={`spiel.${token}`} />
          </div>
        ) : (
          <GegnerAnnehmen token={token} teams={meine.map((t) => ({ id: t.id, name: t.name }))} hinweis={`Dein Team braucht mindestens ${mindest} Mitglieder. Danach können sich eure Spieler in der Lobby eintragen.`} />
        )}
      </section>
    );
  }

  if (user) {
    try {
      const { matchId } = await joinPrivateGame(user.id, token);
      redirect(`/lobby/${matchId}`);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      return <Notice title="Beitritt nicht möglich" text={error.message} />;
    }
  }

  return (
    <section className="mx-auto mt-8 max-w-sm space-y-4 text-center" data-testid="game-invite-page" {...(imLook ? { "data-einladungsseite": "" } : {})}>
      <p className="text-sm text-muted" data-testid="game-organizer">{vornameInitial(game.organizer)} lädt dich ein zu einem Privatspiel</p>
      <h1 className="text-3xl font-bold">Spiel #{game.number}</h1>
      <p className="text-muted">
        {formatDateTime(game.startsAt)} Uhr · {game.durationMin} Minuten{game.venueText ? ` · ${game.venueText}` : ""}
      </p>
      <p className="text-sm text-muted">{players} von {game.maxPlayers ?? 10} Plätzen belegt</p>
      <Link href={`/anmelden?next=${encodeURIComponent(`/spiel/${token}`)}`} className="btn btn-primary w-full">Anmelden oder registrieren und mitspielen</Link>
    </section>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <section className="mx-auto mt-10 max-w-sm space-y-3 text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-muted">{text}</p>
      <Link href="/" className="btn btn-ghost">Zur Startseite</Link>
    </section>
  );
}
