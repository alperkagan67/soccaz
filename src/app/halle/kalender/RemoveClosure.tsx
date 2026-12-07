"use client";

import { ActionButton } from "@/components/ActionButton";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";

/** Eine Sperrzeit entfernen (mit Rückfrage). */
export function RemoveClosure({ action, label, locale = DEFAULT_LOCALE }: { action: () => Promise<ActionState>; label: string; locale?: Locale }) {
  const tr = translator(locale);
  return <ActionButton action={action} label={tr("halle.kal.entfernen")} confirm={tr("halle.kal.entfernenFrage", { label })} pendingText={tr("ui.pending")} />;
}
