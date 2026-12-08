import type { Metadata } from "next";
import { canUser, type Permission } from "@/lib/roles";
import { getCurrentUser } from "./session";

/**
 * Seitentitel im Admin-Bereich nur mit Berechtigung: der Titel geht schon raus, bevor die Umleitung aus `requirePermission` im Browser greift.
 * Ohne Recht bleibt es beim Standardtitel; umgeleitet wird hier nicht.
 */
export function adminMetadata(permission: Permission, title: string): () => Promise<Metadata> {
  return async () => (canUser(await getCurrentUser(), permission) ? { title } : {});
}
