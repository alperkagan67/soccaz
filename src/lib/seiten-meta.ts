// Meta-Texte der Plattform (title, description, Manifest) je Betriebsart. WICHTIG: Aufrufer müssen zur LAUFZEIT auswerten (await connection()): TURNIER_ONLY ist beim Docker-Build nicht gesetzt,
// ein beim Bauen ausgewerteter Text bliebe auch in der Betriebsart TURNIER_ONLY der alte.
import { translate, type Locale } from "./i18n";
import { turnierOnlyOn } from "./turnier-only";

export const META_TITEL = "Socaz – Hallenfußball. Gegner finden. Spielen.";
export const META_BESCHREIBUNG = "Finde Gegner für Hallenfußball in NRW: Team gründen, Spieler einladen, Spiel ausmachen, Anstoß.";

export function seitenMeta(locale: Locale, env: Record<string, string | undefined> = process.env): { title: string; description: string } {
  if (!turnierOnlyOn(env)) return { title: META_TITEL, description: META_BESCHREIBUNG };
  return { title: translate(locale, "meta.turnier.title"), description: translate(locale, "meta.turnier.description") };
}
