import { positionAnzeige } from "@/lib/position-anzeige";

/** Untertitel von /app: „Position · Stadt“. Ein Konto kann Position oder Stadt (noch) nicht haben; dann steht nur das Vorhandene da, nie das Wort „null“, und ohne beides gar nichts. */
export function profilMeta(position: string | null | undefined, city: string | null | undefined): string | undefined {
  const text = [positionAnzeige(position), city].map((x) => x?.trim()).filter((x): x is string => Boolean(x)).join(" · ");
  return text || undefined;
}
