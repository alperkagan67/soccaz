import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { assistentAn } from "@/server/turnier-assistent";
import { kontoSatz } from "@/components/KontoHinweis";
import { requireUser } from "@/server/session";
import { getTournament } from "@/server/tournaments";
import { anzeige } from "../../anzeige-font";
import { TurnierFertig } from "./TurnierFertig";

export const metadata: Metadata = { title: "Turnier angelegt", robots: { index: false } };

/** Abschluss des Assistenten im selben Look: nur für den Veranstalter (oder Admin) des gerade angelegten Turniers. */
export default async function FertigPage({ params }: PageProps<"/app/turniere/neu/fertig/[id]">) {
  const { id } = await params;
  const user = await requireUser("/app/turniere/neu");
  if (!(await assistentAn())) redirect(`/turniere/${id}`);
  const data = await getTournament(id, { id: user.id, role: user.role }, null);
  if (!data || !data.viewer?.isOrganizer) notFound();
  const { tournament: t, pricing } = data;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const link = t.inviteToken ? `${process.env.APP_URL ?? `${proto}://${host}`}/turniere/${t.id}?t=${t.inviteToken}` : null;
  const kosten = pricing.totalCents ? `${formatEuro(pricing.totalCents)} Hallenkosten` : "kostenlos";
  return (
    <TurnierFertig
      klasse={anzeige.variable}
      id={t.id}
      name={t.name}
      teams={t.maxTeams}
      stadt={t.city}
      zeit={t.startsAt ? `${formatDateTime(t.startsAt)} Uhr` : "—"}
      kosten={kosten}
      privat={t.isPrivate}
      link={link}
      kontoSatz={(await kontoSatz()) || undefined}
    />
  );
}
