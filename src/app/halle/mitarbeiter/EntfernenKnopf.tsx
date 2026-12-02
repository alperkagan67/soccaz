"use client";

import { ActionButton } from "@/components/ActionButton";
import type { ActionState } from "@/lib/validation";

/** Einen Mitarbeiter oder eine offene Einladung entfernen (mit Rückfrage). */
export function EntfernenKnopf({ action, label }: { action: () => Promise<ActionState>; label: string }) {
  return <ActionButton action={action} label="Entfernen" confirm={`${label} wirklich entfernen? Der Zugang endet sofort.`} />;
}
