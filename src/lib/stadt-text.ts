import type { Translator } from "@/lib/i18n";

/** Anzeigename einer Stadt aus der Liste CITIES. Der Wert (value, Adresse, Datenbank) bleibt deutsch; nur „Andere (NRW)“ ist ein Wort und wird übersetzt. */
export const ANDERE_STADT = "Andere (NRW)";
export const stadtLabel = (t: Translator, stadt: string): string => (stadt === ANDERE_STADT ? t("page.city.other") : stadt);
