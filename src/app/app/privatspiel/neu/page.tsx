import type { Metadata } from "next";
import { nextQuarterHourInput } from "@/lib/time";
import { requireUser } from "@/server/session";
import { accessHolders } from "@/server/venue-access-rules";
import { listPublicVenues } from "@/server/venues";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { PrivateGameForm } from "./PrivateGameForm";

export const metadata: Metadata = { title: "Privatspiel anlegen" };

export default async function NewPrivateGamePage() {
  const user = await requireUser("/app/privatspiel/neu");
  // Freiwillige Hallenwahl (Vertrag 011 AC-16): nur freigegebene, aktive Hallen; mit Zugang muss die Halle zusagen
  const mitZugang = new Set((await accessHolders()).keys());
  const hallen = (await listPublicVenues()).map((v) => ({ id: v.id, name: v.name, city: v.city, mitZugang: mitZugang.has(v.id) }));
  return (
    <section className="mx-auto mt-4 max-w-md space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Privatspiel anlegen</h1>
        <p className="text-sm text-muted">Für deine Freundesgruppe: nicht öffentlich, nur über den Einladungslink erreichbar, zählt nicht für die Rangliste. Du teilst die Spieler in Team Rot und Team Blau ein oder lässt zufällig verteilen.</p>
      </div>
      <PrivateGameForm min={nextQuarterHourInput()} defaultCity={user.city} aus={await zahlungenAus()} hallen={hallen} />
    </section>
  );
}
