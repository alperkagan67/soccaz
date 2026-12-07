import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDateTime } from "@/lib/time";
import { strengthText } from "@/lib/labels";
import { getCurrentUser } from "@/server/session";
import { getRequest, myAdminTeams } from "@/server/requests";
import { db } from "@/db";
import { matches, teams } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isPlatformAdmin } from "@/lib/roles";
import { teamRosterFuer, teamStrength } from "@/server/roster";
import { guestRosterZeilen, type GastZeile } from "@/lib/guest-roster";
import { AcceptForm } from "./AcceptForm";
import { CancelButton } from "./CancelButton";
import { lookAn } from "@/server/look-schalter";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { positionAnzeige } from "@/lib/position-anzeige";

export const metadata: Metadata = { title: "Spielsuche" };

export default async function RequestPage({ params }: PageProps<"/suche/[id]">) {
  const { id } = await params;
  const request = await getRequest(id);
  if (!request) notFound();

  // Herausforderungen sind jetzt Lobbys: alte Links führen dorthin
  if (request.targetTeamId) {
    const [lobby] = await db.select({ id: matches.id }).from(matches).where(eq(matches.requestId, request.id));
    if (lobby) redirect(`/lobby/${lobby.id}`);
  }

  const user = await getCurrentUser();
  const adminTeams = user?.onboardedAt ? await myAdminTeams(user.id) : [];
  const isOwner = adminTeams.some((t) => t.id === request.teamId);
  const challenge = request.targetTeamId
    ? (await db.select({ id: teams.id, name: teams.name, slug: teams.slug }).from(teams).where(eq(teams.id, request.targetTeamId)))[0]
    : null;
  const acceptTeams = adminTeams.filter((t) => t.id !== request.teamId && (!challenge || t.id === challenge.id));

  const [roster, strength] = await Promise.all([teamRosterFuer(request.teamId, { id: user?.id ?? null, plattformAdmin: isPlatformAdmin(user) }), teamStrength(request.teamId)]);

  const closedText =
    request.status === "matched"
      ? "Für diese Spielsuche wurde schon ein Gegner gefunden."
      : request.status === "cancelled"
        ? "Diese Spielsuche wurde zurückgezogen."
        : "Diese Spielsuche ist abgelaufen.";

  const imLook = await lookAn(); // Neuer Look (Paket L7a, Schalter look_start_enabled, Standard AUS): nur Kopf und Gestaltung ändern sich, Inhalt, Formulare und Aktionen sind unverändert
  return (
    <div className="space-y-4" {...(imLook ? { "data-suche": "" } : {})}>
      <header>
        <p className="text-sm text-muted">
          {challenge ? "Herausforderung" : request.visibility === "private" ? "Private Spielsuche (nur über Link)" : "Öffentliche Spielsuche"}
        </p>
        <h1 className="text-2xl font-bold">
          <Link href={`/teams/${request.teamSlug}`} className="inline-flex min-h-11 items-center hover:text-accent-fg">{request.teamName}</Link>{" "}
          {challenge ? (
            <>
              fordert <Link href={`/teams/${challenge.slug}`} className="hover:text-accent-fg">{challenge.name}</Link> heraus
            </>
          ) : (
            "sucht einen Gegner"
          )}
        </h1>
      </header>

      <dl className="card grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted">Anstoß</dt><dd className="font-semibold">{formatDateTime(request.startsAt)} Uhr</dd></div>
        <div><dt className="text-muted">Dauer</dt><dd className="font-semibold">{request.durationMin} Minuten</dd></div>
        <div><dt className="text-muted">Stadt</dt><dd className="font-semibold">{request.city}</dd></div>
        <div><dt className="text-muted">Gesuchte Stärke</dt><dd className="font-semibold">{strengthText(request.strength)}</dd></div>
        {request.note && <div className="col-span-2"><dt className="text-muted">Hinweis</dt><dd>{request.note}</dd></div>}
      </dl>

      <section className="card space-y-2" aria-label="Spieler des suchenden Teams" data-testid="request-roster">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Spieler von {request.teamName}</h2>
          <span className="text-xs text-muted">Elo {strength.elo}{strength.matches === 0 ? " (geschätzt)" : ""}</span>
        </div>
        {user ? (
          <ul className="space-y-1 text-sm">
            {roster.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-2">
                {!m.profilOffen ? <span>{m.name}</span> : <Link href={`/spieler/${m.userId}`} className="inline-flex min-h-11 items-center hover:text-accent-fg">{m.name}</Link>}
                <span className="text-xs text-muted">{[positionAnzeige(m.position), m.elo ? `Elo ${m.elo}` : null, m.isAdmin ? "Admin" : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <GuestRoster zeilen={guestRosterZeilen(roster)} />
        )}
      </section>

      {!request.isOpen ? (
        <p className="card text-muted">{closedText}</p>
      ) : isOwner ? (
        <CancelButton requestId={request.id} />
      ) : !user ? (
        <Link href={`/anmelden?next=${encodeURIComponent(`/suche/${request.id}`)}`} className="btn btn-primary w-full">
          Anmelden und annehmen
        </Link>
      ) : challenge && acceptTeams.length === 0 ? (
        <p className="card text-muted">Diese Herausforderung gilt {challenge.name}. Nur deren Captains können sie annehmen.</p>
      ) : acceptTeams.length > 0 ? (
        <AcceptForm requestId={request.id} teams={acceptTeams.map((t) => ({ id: t.id, name: t.name }))} aus={await zahlungenAus()} />
      ) : (
        <div className="card space-y-2">
          <p className="text-muted">Nur Captains können eine Spielsuche annehmen. Du brauchst ein eigenes Team.</p>
          <Link href="/app/teams/neu" className="btn btn-ghost w-full">Team gründen</Link>
        </div>
      )}
    </div>
  );
}

/** Gäste sehen Anzahl und Initialen; Namen nur bei Profilen mit Gäste-Freigabe. Positionen und Elo gibt es erst nach der Anmeldung. */
function GuestRoster({ zeilen }: { zeilen: GastZeile[] }) {
  return (
    <div className="space-y-2 text-sm" data-testid="request-roster-guest">
      <p className="text-muted">{zeilen.length} Spieler.{zeilen.some((z) => !z.frei) ? ` ${zeilen.some((z) => z.frei) ? "Weitere Namen" : "Namen"} siehst du nach der Anmeldung.` : ""}</p>
      <ul className="flex flex-wrap gap-2" aria-label="Initialen der Spieler">
        {zeilen.map((z, n) => (
          <li key={n} className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">{z.text}</li>
        ))}
      </ul>
    </div>
  );
}
