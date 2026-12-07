import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { teams, users } from "@/db/schema";
import { gastSichtbarWhere, profilIndexierungAn } from "@/server/profil-sicht";
import { venues } from "@/db/schema-finance";
import { pfadGesperrt, turnierOnlyOn } from "@/lib/turnier-only";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = process.env.APP_URL ?? "http://localhost:3100";
  const nurTurnier = turnierOnlyOn();
  const fixed = ["", "/suche", "/spiele", "/rangliste", "/spieler", "/hilfe", "/kontakt", "/teams", "/matchmaking", "/hallen", "/mitspieler", "/ligen", "/turniere", "/profitag", "/impressum", "/datenschutz", "/agb", "/hausordnung"].filter((p) => !(nurTurnier && pfadGesperrt(p))).map((p) => ({ url: `${base}${p}` })); // TURNIER_ONLY: gesperrte Seiten stehen nicht in der Sitemap
  // Immer neueste zuerst (sonst ist bei Erreichen der Grenze Zufall, wer fehlt). Höchstens 3 × 5000 Adressen plus die festen Seiten: weit unter den 50.000 je Sitemap, darum kein generateSitemaps.
  const teamRows = await db.select({ slug: teams.slug }).from(teams).where(and(isNull(teams.archivedAt), eq(teams.kind, "team"))).orderBy(desc(teams.createdAt), teams.id).limit(5000);
  const venueRows = nurTurnier ? [] : await db.select({ id: venues.id }).from(venues).where(and(eq(venues.active, true), eq(venues.approvalStatus, "approved"))).orderBy(desc(venues.createdAt), venues.id).limit(5000);
  // Profile für Gäste: nur mit eingeschalteter Indexierung (Einstellung profile_index_enabled, Standard AUS) und nur gast-sichtbare
  const profilRows = (await profilIndexierungAn()) ? await db.select({ id: users.id }).from(users).where(gastSichtbarWhere()).orderBy(desc(users.createdAt), users.id).limit(5000) : [];
  return [...fixed, ...teamRows.map((t) => ({ url: `${base}/teams/${t.slug}` })), ...venueRows.map((v) => ({ url: `${base}/hallen/${v.id}` })), ...profilRows.map((u) => ({ url: `${base}/spieler/${u.id}` }))];
}
