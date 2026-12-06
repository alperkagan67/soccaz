import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { users } from "@/db/schema";
import { getSetting } from "./settings";

// Profil für Gäste (ohne Anmeldung) sichtbar (Entscheid t2q, Variante B). EINE Stelle für die Frage "ist dieses Profil für Gäste sichtbar?": dieselbe Bedingung in Profilseite, Listen, Ranglisten, Teamseite, Medien und Sitemap.
// Gäste-Sichtbarkeit wirkt erst mit der Wahl der Person (Standard AUS); nie für gesperrte oder nicht eingerichtete Konten.

type Zeile = { profilePublic: boolean; profileGuestVisible: boolean; bannedAt: Date | null; onboardedAt: Date | null };

/** Ist das Profil für Gäste sichtbar? (für Zeilen, die schon geladen sind) */
export const istGastSichtbar = (u: Zeile | null | undefined): boolean => Boolean(u && u.profilePublic && u.profileGuestVisible && !u.bannedAt && u.onboardedAt);

/** Dieselbe Bedingung für Datenbankabfragen (users). */
export const gastSichtbarWhere = () => and(eq(users.profilePublic, true), eq(users.profileGuestVisible, true), isNull(users.bannedAt), isNotNull(users.onboardedAt));

/** Dürfen Suchmaschinen gast-sichtbare Profile aufnehmen? Einstellung `profile_index_enabled`, Standard AUS (noindex). */
export async function profilIndexierungAn(): Promise<boolean> {
  return (await getSetting<boolean>("profile_index_enabled", false)) === true;
}

/** "Öffentlich sichtbarer Spieler" für angemeldete Betrachter: Profil öffentlich, nicht gesperrt, eingerichtet. Eine Bedingung für Anfragen, die ein sichtbares Profil verlangen. */
export const oeffentlichSichtbarWhere = () => and(eq(users.profilePublic, true), isNull(users.bannedAt), isNotNull(users.onboardedAt));

/** Eingerichtetes, nicht gesperrtes Konto, unabhängig von der Profil-Sichtbarkeit (Name bleibt in Teams und Anzeigen sichtbar, Nutzerentscheid 2026-12-04). */
export const eingerichtetWhere = () => and(isNull(users.bannedAt), isNotNull(users.onboardedAt));

/** Erscheint in den plattformweiten Spieler- und Ranglisten (Einstellung "In Ranglisten anzeigen"): mit Namen, aber nur mit Link, wenn das Profil öffentlich ist (profilePublic). */
export const ranglistenWhere = () => and(eq(users.rankingsVisible, true), isNull(users.bannedAt), isNotNull(users.onboardedAt));
