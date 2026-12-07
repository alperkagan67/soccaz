"use client";

import { ActionButton } from "@/components/ActionButton";
import { translator, type Locale } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";

/** Einen Mitarbeiter oder eine offene Einladung entfernen (mit Rückfrage). */
export function EntfernenKnopf({ action, label, locale = "de" }: { action: () => Promise<ActionState>; label: string; locale?: Locale }) {
  const t = translator(locale);
  return <ActionButton action={action} label={t("halle.mitarbeiter.entfernen")} confirm={t("halle.mitarbeiter.entfernenFrage", { label })} pendingText={t("halle.mitarbeiter.warten")} />;
}
