import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { isStaging, robotsRules } from "@/lib/staging";
import { profilIndexierungAn } from "@/server/profil-sicht";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection(); // APP_ENV und APP_URL zur Anfragezeit lesen, nicht beim Bauen
  const base = process.env.APP_URL ?? "http://localhost:3100";
  const staging = isStaging();
  // Staging sperrt ohnehin alles (keine Abfrage); in Produktion entscheidet die Einstellung profile_index_enabled (Standard AUS), ob /spieler/ gesperrt bleibt
  return { rules: robotsRules(staging, staging ? false : await profilIndexierungAn()), sitemap: `${base}/sitemap.xml` };
}
