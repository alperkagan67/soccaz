import { and, count, desc, eq, ne, or } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { media, type MediaKind } from "@/db/schema-content";
import { audit } from "./audit";
import { isPlatformAdmin, type Role } from "@/lib/roles";
import { matchPhotosEnabled } from "@/lib/media-flags";
import { DomainError } from "./teams";
import { istGastSichtbar } from "./profil-sicht";
import { istTurnierspiel, turnierspielSichtbar } from "./turnier-sicht";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTOS_PER_MATCH = 8;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);
const SIZES: Record<MediaKind, { width: number; height: number; fit: "cover" | "inside" }> = {
  avatar: { width: 256, height: 256, fit: "cover" },
  team_logo: { width: 256, height: 256, fit: "cover" },
  match_photo: { width: 1280, height: 1280, fit: "inside" },
};

/** Prüft, dass es wirklich ein Bild ist, und kodiert es neu: richtige Ausrichtung, feste Größe, keine Metadaten (EXIF/GPS), WebP. */
export async function processImage(input: Buffer, kind: MediaKind): Promise<Buffer> {
  if (input.length === 0) throw new DomainError("Die Datei ist leer.");
  if (input.length > MAX_UPLOAD_BYTES) throw new DomainError("Das Bild ist größer als 5 MB.");
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000, failOn: "error" });
    const meta = await image.metadata();
    if (!meta.format || !ACCEPTED.has(meta.format)) throw new DomainError("Erlaubt sind JPEG, PNG und WebP.");
    const size = SIZES[kind];
    return await image.rotate().resize({ width: size.width, height: size.height, fit: size.fit, withoutEnlargement: size.fit === "inside" }).webp({ quality: 82 }).toBuffer();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("Das Bild konnte nicht gelesen werden.");
  }
}

async function canUpload(actor: { id: string; role: string }, kind: MediaKind, refId: string): Promise<boolean> {
  if (kind === "avatar") return refId === actor.id;
  if (kind === "team_logo") {
    if (actor.role === "admin") return true;
    const [m] = await db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, refId), eq(teamMembers.userId, actor.id)));
    return m?.role === "admin";
  }
  const [p] = await db
    .select({ status: matches.status, startsAt: matches.startsAt })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matchParticipants.matchId, refId), eq(matchParticipants.userId, actor.id)));
  return Boolean(p && p.status !== "cancelled" && p.startsAt.getTime() <= Date.now());
}

export async function storeImage(actor: { id: string; role: string }, kind: MediaKind, refId: string, file: Buffer): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(refId)) throw new DomainError("Ungültiges Ziel.");
  if (kind === "match_photo" && !matchPhotosEnabled()) throw new DomainError("Spielfotos sind noch nicht verfügbar."); // bis zum Social-Media-Teil aus
  if (!(await canUpload(actor, kind, refId))) throw new DomainError("Dafür fehlt dir die Berechtigung.");
  const data = await processImage(file, kind);

  return db.transaction(async (tx) => {
    if (kind === "match_photo") {
      const [{ n }] = await tx.select({ n: count() }).from(media).where(and(eq(media.kind, kind), eq(media.refId, refId), eq(media.status, "visible")));
      if (n >= MAX_PHOTOS_PER_MATCH) throw new DomainError(`Maximal ${MAX_PHOTOS_PER_MATCH} Fotos pro Spiel.`);
    }
    const [row] = await tx.insert(media).values({ ownerId: actor.id, kind, refId, mime: "image/webp", data }).returning({ id: media.id });
    const url = `/api/media/${row.id}`;
    if (kind === "avatar") await tx.update(users).set({ avatarUrl: url }).where(eq(users.id, refId));
    if (kind === "team_logo") await tx.update(teams).set({ logoUrl: url }).where(eq(teams.id, refId));
    if (kind !== "match_photo") await tx.delete(media).where(and(eq(media.kind, kind), eq(media.refId, refId), ne(media.id, row.id))); // nur das aktuelle Bild behalten
    await audit(actor.id, "media.upload", "media", row.id, { after: { kind, refId, bytes: data.length } }, tx);
    return url;
  });
}

/**
 * Spielfotos (Anwaltspaket 4e): nur wer das Spiel sehen darf. Turnierspiel: turnierspielSichtbar (privates Turnier nur Beteiligte, Halle oder Einladungslink);
 * anderes Spiel: öffentlich oder Teilnehmer, Mitglied eines der beiden Teams, Plattform-Admin. Ohne Betrachter nie.
 */
async function spielFotoSichtbar(matchId: string, viewer: { id: string; role: string } | null, token?: unknown): Promise<boolean> {
  if (!viewer) return false;
  if (await istTurnierspiel(matchId)) return turnierspielSichtbar(matchId, viewer, token);
  const [m] = await db.select({ visibility: matches.visibility, home: matches.homeTeamId, away: matches.awayTeamId }).from(matches).where(eq(matches.id, matchId));
  if (!m) return false;
  if (m.visibility === "public" || isPlatformAdmin({ role: viewer.role as Role })) return true;
  const [p] = await db.select({ id: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, viewer.id))).limit(1);
  if (p) return true;
  const [tm] = await db.select({ id: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.userId, viewer.id), or(eq(teamMembers.teamId, m.home), eq(teamMembers.teamId, m.away)))).limit(1);
  return Boolean(tm);
}

/** Bild holen. Profilbild und Teamlogo wie bisher für jeden Angemeldeten; ein Spielfoto nur mit `viewer`, der das Spiel sehen darf (sonst null, wie ein unbekanntes Bild). */
export async function getMedia(id: string, viewer: { id: string; role: string } | null = null, token?: unknown) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select({ data: media.data, mime: media.mime, status: media.status, kind: media.kind, refId: media.refId }).from(media).where(eq(media.id, id));
  if (!row || row.status !== "visible") return null;
  if (row.kind === "match_photo" && !(await spielFotoSichtbar(row.refId, viewer, token))) return null;
  return row;
}

/**
 * Bild für einen Gast (nicht angemeldet): NUR das Profilbild (Art avatar) einer Person, die ihr Profil für Gäste sichtbar gemacht hat (gast-sichtbar, nicht gesperrt, eingerichtet).
 * Alles andere (Teamlogo, Spielfotos, Bilder anderer Personen) bleibt für Gäste "nicht gefunden", wie bisher (Entscheid t2q 2026-11-24, Backlog 243; Ausnahme Variante B).
 */
export async function getMediaFuerGast(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ data: media.data, mime: media.mime, status: media.status, kind: media.kind, refId: media.refId })
    .from(media)
    .where(and(eq(media.id, id), eq(media.kind, "avatar"), eq(media.status, "visible")));
  if (!row) return null;
  const [owner] = await db.select({ profilePublic: users.profilePublic, profileGuestVisible: users.profileGuestVisible, bannedAt: users.bannedAt, onboardedAt: users.onboardedAt, avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, row.refId));
  // das ist wirklich das aktuelle Profilbild dieser Person (ein ersetztes, noch sichtbares altes Bild wird nicht ausgeliefert)
  if (!istGastSichtbar(owner) || owner.avatarUrl !== `/api/media/${id}`) return null;
  return row;
}

export async function listMatchPhotos(matchId: string) {
  if (!matchPhotosEnabled()) return [];
  return db.select({ id: media.id, ownerId: media.ownerId }).from(media).where(and(eq(media.kind, "match_photo"), eq(media.refId, matchId), eq(media.status, "visible"))).orderBy(desc(media.createdAt));
}

export async function removeMedia(actor: { id: string; role: string }, id: string) {
  const [row] = await db.select().from(media).where(eq(media.id, id));
  if (!row || row.status === "removed") throw new DomainError("Bild nicht gefunden.");
  const mod = actor.role === "admin";
  if (row.ownerId !== actor.id && !mod) throw new DomainError("Das darfst du nicht.");
  await db.update(media).set({ status: "removed" }).where(eq(media.id, id));
  if (row.kind === "avatar") await db.update(users).set({ avatarUrl: null }).where(eq(users.id, row.refId));
  if (row.kind === "team_logo") await db.update(teams).set({ logoUrl: null }).where(eq(teams.id, row.refId));
  await audit(actor.id, "media.remove", "media", id, { before: { kind: row.kind } });
}
