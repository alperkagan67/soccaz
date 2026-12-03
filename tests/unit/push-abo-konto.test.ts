import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Push-Abo: Das Konto kommt allein aus der Sitzung; aus dem Objekt des Browsers werden nur benannte Felder übernommen. Das Verhalten prüft tests/integration/push-abo-konto.test.ts.
const lies = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const funktion = (quelle: string, kopf: string) => {
  const a = quelle.indexOf(kopf);
  expect(a, kopf).toBeGreaterThan(-1);
  return quelle.slice(a, quelle.indexOf("\n}\n", a));
};

describe("Push-Abo speichern", () => {
  it("die Aktion reicht das Browser-Objekt nicht weiter", () => {
    const a = funktion(lies("src/server/actions.ts"), "export async function savePushSubscriptionAction");
    expect(a).not.toContain("...sub");
    expect(a).toContain("savePushSubscription(user.id, { endpoint, p256dh, auth, userAgent:");
  });
  it("die Fachfunktion schreibt nur benannte Felder; das Konto ist ihr erstes Argument", () => {
    const f = funktion(lies("src/server/notifications.ts"), "export async function savePushSubscription(");
    expect(f).not.toContain("...sub");
    expect(f).toContain(".values({ userId, endpoint: sub.endpoint, ...felder })");
    expect(f).toContain("const felder = { p256dh: sub.p256dh, auth: sub.auth, userAgent: sub.userAgent ?? null };");
  });
});
