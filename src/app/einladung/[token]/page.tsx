import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LookSeite } from "@/components/look/LookSeite";
import { lookAn } from "@/server/look-schalter";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { einladungAbsichtVorhanden } from "@/server/einladung-absicht";
import { anmeldenMitEinladungAction } from "@/server/einladung-absicht-actions";
import { getCurrentUser } from "@/server/session";
import { getInvitePreview } from "@/server/teams";
import { AutoBeitritt } from "./AutoBeitritt";
import { EinladungLook } from "./EinladungLook";
import { JoinForm } from "./JoinForm";

export const metadata: Metadata = { title: "Einladung", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/einladung/[token]">) {
  const { token } = await params;
  const [preview, user] = await Promise.all([getInvitePreview(token), getCurrentUser()]);
  // Frisch angemeldet, aber noch nicht eingerichtet: erst Onboarding, danach zurück zur Einladung.
  if (user && !user.onboardedAt) redirect(`/willkommen?next=${encodeURIComponent(`/einladung/${token}`)}`);

  // Auto-Beitritt (Team-Pflicht): nur mit gültiger Einladung, eingerichtetem Konto und der Absicht, die diese Person selbst gesetzt hat (Cookie, nur lesen). Der Beitritt selbst
  // ist eine Server-Aktion (POST) in der Komponente, nie ein Schreibweg beim Aufruf dieser Seite. Ohne Absicht bleibt der Knopf "Team beitreten".
  const imLook = await lookAn();
  if (user && preview.status === "valid" && (await einladungAbsichtVorhanden(token))) {
    const ersatz = <JoinForm token={token} knopfClassName={imLook ? "lk-btn lk-btn-haupt" : undefined} fehlerClassName={imLook ? "lk-fehler" : "error"} />;
    const auto = <AutoBeitritt token={token} statusText={translate(DEFAULT_LOCALE, "team.einladung.wirdBeigetreten")} statusClassName={imLook ? "lk-text" : "text-muted"} fehlerClassName={imLook ? "lk-fehler" : "error"} className="space-y-3" ersatz={ersatz} />;
    if (imLook) return <LookSeite><section className="lk-karte lk-stand lk-stand-haupt space-y-3" data-testid="einladung-karte"><h1 className="lk-seitentitel lk-anzeige">{preview.team.teamName}</h1>{auto}</section></LookSeite>;
    return (
      <section className="mx-auto mt-8 max-w-sm space-y-4 text-center">
        <h1 className="text-3xl font-bold">{preview.team.teamName}</h1>
        {auto}
      </section>
    );
  }

  // Neuer Look (Schalter look_start_enabled, Standard AUS): derselbe Ablauf, nur die Darstellung
  if (await lookAn()) return <LookSeite><EinladungLook vorschau={preview} token={token} angemeldet={Boolean(user)} /></LookSeite>;

  if (preview.status === "invalid") {
    return <Notice title="Link ungültig" text="Diesen Einladungslink gibt es nicht. Bitte frag den Captain nach einem neuen." />;
  }
  if (preview.status === "expired") {
    return <Notice title="Link abgelaufen" text={`Die Einladung für ${preview.team.teamName} ist abgelaufen. Bitte den Captain um einen neuen Link.`} />;
  }

  const { team, members } = preview;

  return (
    <section className="mx-auto mt-8 max-w-sm space-y-4 text-center">
      <p className="text-sm text-muted">Du wurdest eingeladen zu</p>
      <h1 className="text-3xl font-bold">{team.teamName}</h1>
      <p className="text-muted">{team.city} · {members} {members === 1 ? "Spieler" : "Spieler"} im Kader</p>
      {user ? (
        <JoinForm token={token} />
      ) : (
        <>
          <form action={anmeldenMitEinladungAction.bind(null, token)}>
            <button type="submit" className="btn btn-primary w-full">Anmelden und beitreten</button>
          </form>
          <p className="text-sm text-muted" data-testid="invite-steps">So geht es weiter: anmelden, in wenigen Schritten einrichten (Name, Stadt, Position, Geburtsdatum), danach trittst du dem Team bei.</p>
        </>
      )}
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
