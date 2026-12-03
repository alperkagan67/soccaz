import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { listColleagues, MAX_ACCESS_PER_VENUE } from "@/server/venue-access";
import { meineHallenKalender } from "@/server/venue-calendar";
import { inviteColleagueAction, removeColleagueAction } from "@/server/venue-staff-actions";
import { requireVenueManager } from "@/server/venue-session";
import { EinladenForm } from "./EinladenForm";
import { EntfernenKnopf } from "./EntfernenKnopf";
import { lookAn } from "@/server/look-schalter";
import { HalleKopf } from "@/app/halle/HalleLook";

export const metadata: Metadata = { title: "Mitarbeiter", robots: { index: false } };

/**
 * Für Hallenbetreiber: Mitarbeiter der eigenen Halle einladen und entfernen (Vertrag 011 v4, AC-17/18). Jeder Mitarbeiter hat einen eigenen, persönlichen Zugang (eigenes Google-Konto).
 * Zugang serverseitig (requireVenueManager, danach je Halle in der Datenbank).
 */
export default async function MitarbeiterPage() {
  await connection();
  const user = await requireVenueManager("/halle/mitarbeiter");
  const hallen = await meineHallenKalender(user.id);
  const teams = await Promise.all(hallen.map(async (h) => ({ halle: h, zeilen: await listColleagues(user.id, h.id) })));
  const imLook = await lookAn(); // Neuer Look (Paket L6b, Schalter look_start_enabled, Standard AUS): nur der Kopf ändert sich, Inhalte und Formulare sind dieselben Elemente
  return (
    <section className="mx-auto mt-4 max-w-2xl space-y-6" {...(imLook ? { "data-halle": "" } : {})}>
      {imLook ? (
        <HalleKopf titel="Mitarbeiter" rueckweg />
      ) : (
        <>
          <p>
            <Link href="/halle" className="underline">
              Meine Halle
            </Link>
          </p>
          <h1 className="text-2xl font-bold">Mitarbeiter</h1>
        </>
      )}
      <p className="text-sm text-muted">Jeder Mitarbeiter meldet sich mit seinem eigenen Google-Konto an und beantwortet Anfragen für die Halle. Zugänge teilst du nicht: Lade jede Person einzeln ein.</p>
      {teams.map(({ halle, zeilen }) => (
        <div key={halle.id} className="card space-y-4" data-testid={`mitarbeiter-${halle.id}`}>
          {hallen.length > 1 && <h2 className="text-lg font-semibold">{halle.name}</h2>}
          <ul className="space-y-2" aria-label={`Zugänge ${halle.name}`}>
            {zeilen.map((z) => {
              const letzte = z.isMe && zeilen.filter((x) => x.kind === "active").length <= 1; // die einzige aktive Person: kein Entfernen anbieten (der Server weist es ohnehin ab)
              return (
              <li key={z.id} className="flex flex-wrap items-center justify-between gap-2" data-testid={z.kind === "invited" ? "mitarbeiter-eingeladen" : "mitarbeiter-aktiv"}>
                <span>
                  {z.kind === "invited" ? (
                    <>
                      {z.invitedEmail} <span className="text-sm text-muted">(eingeladen, wartet auf die Anmeldung)</span>
                    </>
                  ) : (
                    <>
                      {z.name ?? "Mitarbeiter"} {z.isMe && <span className="text-sm text-muted">(du)</span>}
                    </>
                  )}
                </span>
                {letzte ? (
                  <span className="basis-full text-sm text-muted" data-testid="mitarbeiter-letzte">
                    Du bist die einzige Person mit Zugang. Möchtest du dich entfernen, wende dich an Socaz:{" "}
                    <Link href="/kontakt" className="underline">
                      Kontakt
                    </Link>
                  </span>
                ) : (
                  <EntfernenKnopf action={removeColleagueAction.bind(null, halle.id, z.id)} label={z.kind === "invited" ? "Die Einladung" : z.isMe ? "Dich" : (z.name ?? "Den Mitarbeiter")} />
                )}
              </li>
              );
            })}
          </ul>
          {zeilen.length < MAX_ACCESS_PER_VENUE ? (
            <EinladenForm action={inviteColleagueAction.bind(null, halle.id)} uid={halle.id} />
          ) : (
            <p className="text-sm">Diese Halle hat die höchste Zahl an Zugängen ({MAX_ACCESS_PER_VENUE}). Entferne zuerst jemanden, um eine weitere Person einzuladen.</p>
          )}
        </div>
      ))}
    </section>
  );
}
