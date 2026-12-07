import type { MessageKey, Translator } from "@/lib/i18n";

/** Name der Spielstärke-Stufe 1 bis 5 in der Sprache des Translators (Deutsch = `STRENGTH_LABELS` in `labels.ts`). */
export const staerkeLabel = (t: Translator, n: number): string => t(`page.strength.${n}` as MessageKey);
