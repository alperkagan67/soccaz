// Ist Web-Push auf diesem Server eingerichtet (öffentlicher UND privater Schlüssel)? Nur dann verspricht die Oberfläche Push. Ohne Prüfung der Schlüssel selbst (das tut der Versand, src/server/providers/push.ts).
// Zur LAUFZEIT aufrufen (await connection()), sonst entscheidet der Build.
export function pushEingerichtet(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? env.VAPID_PUBLIC_KEY) && env.VAPID_PRIVATE_KEY);
}
