import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { erlaubtePushAdresse, PUSH_ADRESSE_MAX } from "@/lib/push-adresse";

// Backlog 447: Der Server sendet an die gespeicherte Push-Adresse. Erlaubt sind nur https und die Hosts der bekannten Push-Dienste, beim Speichern und vor dem Senden.
const m = vi.hoisted(() => ({ send: vi.fn(async () => {}) }));
vi.mock("web-push", () => ({ default: { setVapidDetails: () => {}, sendNotification: m.send } }));

const ERLAUBT = [
  "https://fcm.googleapis.com/fcm/send/abc:DEF-123_x",
  "https://fcm.googleapis.com/wp/abc",
  "https://android.googleapis.com/gcm/send/abc",
  "https://updates.push.services.mozilla.com/wpush/v2/gAAAAA",
  "https://web.push.apple.com/QGuQyav",
  "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAD%2fx",
];

const ABGELEHNT: [string, unknown][] = [
  ["kein Text", 42],
  ["leer", ""],
  ["http", "http://fcm.googleapis.com/fcm/send/a"],
  ["fremder Host", "https://push.example.test/a"],
  ["Anhängsel hinten", "https://fcm.googleapis.com.evil.example/a"],
  ["Anhängsel vorn ohne Punkt", "https://evilfcm.googleapis.com/a"],
  ["Anhängsel an Domain", "https://evilpush.apple.com/a"],
  ["Unterdomäne eines genauen Hosts", "https://x.fcm.googleapis.com/a"],
  ["die Domain selbst ohne Unternamen", "https://notify.windows.com/a"],
  ["Punkt am Ende", "https://fcm.googleapis.com./a"],
  ["Benutzerangabe", "https://user@fcm.googleapis.com/a"],
  ["Benutzerangabe mit fremdem Ziel", "https://fcm.googleapis.com@evil.example/a"],
  ["Benutzer und Kennwort", "https://a:b@fcm.googleapis.com/a"],
  ["fremder Port", "https://fcm.googleapis.com:8443/a"],
  ["Standardport ausgeschrieben", "https://fcm.googleapis.com:443/a"],
  ["IPv4", "https://127.0.0.1/a"],
  ["IPv4 als Zahl", "https://2130706433/a"],
  ["IPv6", "https://[::1]/a"],
  ["Metadaten-Adresse", "https://169.254.169.254/latest"],
  ["localhost", "https://localhost/a"],
  ["Rückstrich", `https://fcm.googleapis.com${String.fromCharCode(92)}@evil.example/a`],
  ["Raute vor dem Pfad", "https://evil.example#@fcm.googleapis.com/a"],
  ["Frage vor dem Pfad", "https://evil.example?x=fcm.googleapis.com/"],
  ["ohne Pfad", "https://fcm.googleapis.com"],
  ["Großschreibung", "https://FCM.googleapis.com/a"],
  ["Leerzeichen am Anfang", " https://fcm.googleapis.com/a"],
  ["Zeilenumbruch", `https://fcm.googleapis.com/a${String.fromCharCode(10)}b`],
  ["Tabulator im Host", `https://fcm.google${String.fromCharCode(9)}apis.com/a`],
  ["Nicht-ASCII-Punkt", "https://fcm。googleapis。com/a"],
  ["Prozentzeichen im Host", "https://fcm%2egoogleapis.com/a"],
  ["zu lang", `https://fcm.googleapis.com/${"a".repeat(PUSH_ADRESSE_MAX)}`],
];

describe("erlaubtePushAdresse", () => {
  it.each(ERLAUBT)("erlaubt %s", (a) => {
    expect(erlaubtePushAdresse(a)).toBe(true);
  });
  it.each(ABGELEHNT)("lehnt ab: %s", (_name, a) => {
    expect(erlaubtePushAdresse(a)).toBe(false);
  });
  it("jede erlaubte Adresse zerlegt auch der alte Node-Zerleger (web-push) auf denselben Host", async () => {
    const { parse } = await import("node:url"); // absichtlich der alte Zerleger: genau den nutzt web-push
    for (const a of ERLAUBT) expect(parse(a).hostname, a).toBe(new URL(a).hostname);
  });
});

describe("vor dem Senden (Altbestand)", () => {
  beforeEach(() => {
    m.send.mockClear();
    vi.stubEnv("VAPID_PUBLIC_KEY", "oeffentlich");
    vi.stubEnv("VAPID_PRIVATE_KEY", "privat");
  });
  it("fremde Adresse: nichts wird gesendet, das Abo wird nicht als weg gemeldet, die Meldung nennt die Adresse nicht", async () => {
    const { sendPush } = await import("@/server/providers/push");
    const r = await sendPush({ endpoint: "https://intern.example/geheim", p256dh: "p", auth: "a" }, { title: "t", body: "b" });
    expect(m.send).not.toHaveBeenCalled();
    expect(r).toEqual({ status: "failed", detail: "Push-Adresse nicht erlaubt." });
  });
  it("erlaubte Adresse: wird gesendet", async () => {
    const { sendPush } = await import("@/server/providers/push");
    expect(await sendPush({ endpoint: ERLAUBT[0], p256dh: "p", auth: "a" }, { title: "t", body: "b" })).toEqual({ status: "sent" });
    expect(m.send).toHaveBeenCalledTimes(1);
  });
});

describe("beim Speichern", () => {
  const lies = (p: string) => readFileSync(p, "utf8");
  it("die Aktion lehnt ab und die Fachfunktion prüft ein zweites Mal, vor dem Schreiben", () => {
    expect(lies("src/server/actions.ts")).toContain('if (!erlaubtePushAdresse(endpoint)) return { error: "Dieser Push-Dienst wird nicht unterstützt." };'); // nach dem Zusammenführen mit dem Konto-Fix (benannte Felder): der Wert heißt endpoint
    const n = lies("src/server/notifications.ts");
    const f = n.slice(n.indexOf("export async function savePushSubscription"));
    expect(f.indexOf("erlaubtePushAdresse(sub.endpoint)")).toBeGreaterThan(0);
    expect(f.indexOf("erlaubtePushAdresse(sub.endpoint)")).toBeLessThan(f.indexOf(".insert(pushSubscriptions)"));
  });
});
