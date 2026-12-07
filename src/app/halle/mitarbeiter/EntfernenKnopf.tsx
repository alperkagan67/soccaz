"use client";

import { ActionButton } from "@/components/ActionButton";
import { translator, type Locale } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";

/** Wen die Rückfrage meint: eine offene Einladung, die eigene Person oder eine andere Person (mit Namen, sonst "der Mitarbeiter"). */
export type EntfernenArt = "einladung" | "ich" | "person";

/** Einen Mitarbeiter oder eine offene Einladung entfernen (mit Rückfrage; jeder Fall hat seinen eigenen Satz, damit die englische Frage stimmt). */
export function EntfernenKnopf({ action, art, name, locale = "de" }: { action: () => Promise<ActionState>; art: EntfernenArt; name?: string | null; locale?: Locale }) {
  const t = translator(locale);
  const frage = art === "einladung" ? t("halle.mitarbeiter.frage.einladung") : art === "ich" ? t("halle.mitarbeiter.frage.ich") : name ? t("halle.mitarbeiter.frage.person", { name }) : t("halle.mitarbeiter.frage.mitarbeiter");
  return <ActionButton action={action} label={t("halle.mitarbeiter.entfernen")} confirm={frage} pendingText={t("halle.mitarbeiter.warten")} />;
}
