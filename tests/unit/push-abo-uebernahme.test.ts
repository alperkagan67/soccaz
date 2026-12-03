import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 448: Übernahme einer bekannten Push-Adresse nur mit passenden Schlüsseln (Quelltext-Pin; das Verhalten prüft die Integration push-abo-uebernahme.test.ts).
describe("savePushSubscription und die Aktion", () => {
  it("schreibt nur bei eigenem Konto oder gleichen Schlüsseln um und meldet die Ablehnung; die Aktion antwortet freundlich", () => {
    const q = readFileSync("src/server/notifications.ts", "utf8");
    expect(q).toContain("setWhere: or(eq(pushSubscriptions.userId, userId), and(eq(pushSubscriptions.p256dh, sub.p256dh), eq(pushSubscriptions.auth, sub.auth)))");
    expect(q).toContain("return rows.length > 0;");
    expect(readFileSync("src/server/actions.ts", "utf8")).toContain("Dieses Gerät ist schon mit einem anderen Konto verbunden.");
  });
});
