"use client";

import { ActionButton } from "@/components/ActionButton";
import type { ActionState } from "@/lib/validation";

/** Eine Sperrzeit entfernen (mit Rückfrage). */
export function RemoveClosure({ action, label }: { action: () => Promise<ActionState>; label: string }) {
  return <ActionButton action={action} label="Entfernen" confirm={`${label} wirklich entfernen?`} />;
}
