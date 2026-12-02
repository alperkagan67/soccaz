import { getSetting } from "./settings";

/** Schalter des neuen Looks (Paket 1 Fundament): Einstellung `look_start_enabled`, Standard AUS. Aus = die Seiten bleiben im bisherigen Aussehen, Zeichen für Zeichen. */
export const lookAn = async (): Promise<boolean> => (await getSetting<boolean>("look_start_enabled", false)) === true;
