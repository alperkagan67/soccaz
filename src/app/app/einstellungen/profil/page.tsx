import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ImageUpload } from "@/components/ImageUpload";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { ProfileForm } from "../ProfileForm";
import { EinstellungenUnterseite, ProfilKopf } from "../EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen: Profil" };

export default async function ProfilEinstellungenPage() {
  const user = await requireUser("/app/einstellungen/profil");
  const look = await lookAn();
  const profilForm = <ProfileForm name={user.name} city={user.city ?? null} position={user.position ?? null} profilePublic={user.profilePublic} inRanglisten={user.rankingsVisible} gastSichtbar={user.profileGuestVisible} gastEntschieden={user.profileGuestDecidedAt !== null} bio={user.bio ?? null} gamer={{ nickname: user.nickname ?? null, accentColor: user.accentColor ?? null, shirtNumber: user.shirtNumber ?? null, favoriteClub: user.favoriteClub ?? null, strongFoot: user.strongFoot ?? null }} />;
  const bild = user.avatarUrl ? (
    <Image src={user.avatarUrl} alt="Dein Profilbild" width={64} height={64} unoptimized className="size-16 rounded-full object-cover" />
  ) : (
    <div className="grid size-16 place-items-center rounded-full bg-panel2 text-xl font-bold text-muted" aria-hidden>
      {user.name.slice(0, 1).toUpperCase()}
    </div>
  );
  const bildAendern = <ImageUpload kind="avatar" refId={user.id} label="Profilbild ändern" />;
  return (
    <EinstellungenUnterseite look={look} titel="Profil" testId="einst-profil">
      {look ? (
        <ProfilKopf bild={bild} aktion={bildAendern} profilHref={`/spieler/${user.id}`} />
      ) : (
        <div className="flex items-center gap-4">
          {bild}
          <div className="space-y-1">
            {bildAendern}
            <Link href={`/spieler/${user.id}`} className="block text-sm text-accent-fg underline">
              Mein Profil ansehen
            </Link>
          </div>
        </div>
      )}
      {profilForm}
    </EinstellungenUnterseite>
  );
}
