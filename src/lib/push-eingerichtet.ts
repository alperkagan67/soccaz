// EINE Quelle für "Web-Push ist auf diesem Server eingerichtet" (öffentlicher UND privater Schlüssel): Installationshinweis, Häkchen und die Karte "Dieses Gerät". Nur dann verspricht die Oberfläche Push.
// Ohne Prüfung der Schlüssel selbst (das tut der Versand, src/server/providers/push.ts). Zur LAUFZEIT aufrufen (await connection()), sonst entscheidet der Build.
type Env = Record<string, string | undefined>;

/** Der öffentliche Schlüssel für den Browser; null, solange Push nicht vollständig eingerichtet ist. */
export function pushSchluessel(env: Env = process.env): string | null {
  const oeffentlich = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || env.VAPID_PUBLIC_KEY;
  return oeffentlich && env.VAPID_PRIVATE_KEY ? oeffentlich : null;
}

export const pushEingerichtet = (env: Env = process.env): boolean => pushSchluessel(env) !== null;

export type PushGeraet = "unconfigured" | "unsupported" | "denied" | "bereit";

/** Zustand der Karte "Dieses Gerät". Reihenfolge: ohne Einrichtung zuerst, sonst verspräche der Hinweis für das iPhone Push, den es nicht gibt. */
export function pushGeraet(schluessel: string | null, kann: boolean, erlaubnis: () => string): PushGeraet {
  if (!schluessel) return "unconfigured";
  if (!kann) return "unsupported";
  return erlaubnis() === "denied" ? "denied" : "bereit";
}
