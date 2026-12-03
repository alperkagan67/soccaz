import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L4b: Einstellungen im Look. Bei Schalter AUS bleibt die Seite Zeichen für Zeichen die bisherige; bei AN ändert sich nur der Rahmen. Formulare, Konto-löschen-Zeile und Karten-Abschnitt sind in BEIDEN Zweigen dieselben Elemente
// (einmal gebildet, Eigenschaften identisch); Profil-/Gäste-Logik (w3) und Server-Aktionen bleiben unberührt.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Einstellungen im Look (L4b)", () => {
  const seite = lesen("src/app/app/einstellungen/page.tsx");
  const look = lesen("src/app/app/einstellungen/EinstellungenLook.tsx");

  it("die Weiche steht einmal als früher Rückgabezweig; der bisherige Zweig steht darunter", () => {
    expect(zaehle(seite, "if (await lookAn()) {")).toBe(1);
    expect(zaehle(seite, "lookAn()")).toBe(1);
    expect(seite).toContain('<h1 className="text-2xl font-bold">Einstellungen</h1>');
    expect(seite).toContain('<section className="space-y-2" aria-label="Zahlungskarte" data-testid="account-card">');
    expect(seite).toContain('<summary className="cursor-pointer text-sm text-ink">Konto löschen</summary>');
  });
  it("Formulare und Karten-Abschnitt: je EINMAL gebildet (Eigenschaften identisch) und in beiden Zweigen benutzt", () => {
    for (const e of ["<ProfileForm ", "<PrefsForm ", "<DeleteAccountForm />", "<CardChange "]) expect(zaehle(seite, e), e).toBe(1);
    expect(zaehle(seite, "const pushToggle = <PushToggle vapidPublicKey={pushSchluessel()} />;")).toBe(1);
    for (const k of ["{profilForm}", "{pushToggle}", "{prefsForm}", "{loeschenForm}", "{kartenInnen}"]) expect(zaehle(seite, k), k).toBe(2);
    expect(seite).toContain("const loeschenForm = <DeleteAccountForm />;");
    expect(seite).toContain("data-testid=\"account-card-pausiert\""); // Karten-Texte (Zahlungen AUS) bleiben im Karten-Inneren
    expect(zaehle(seite, "pushDa={pushEingerichtet()}")).toBe(1);
  });
  it("die Komposition ist reine Darstellung: keine Server-, DB- oder Formular-Importe", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/^import .*(ProfileForm|PrefsForm|PushToggle|CardChange|DeleteAccountForm)/m);
    expect(look).not.toMatch(/^"use client"/);
  });
  it("Formulare, Server-Aktionen und Profil-/Gäste-Logik ohne Look-Bezug (nicht angefasst)", () => {
    for (const f of ["src/app/app/einstellungen/ProfileForm.tsx", "src/app/app/einstellungen/PrefsForm.tsx", "src/app/app/einstellungen/PushToggle.tsx", "src/app/app/einstellungen/CardChange.tsx", "src/server/notifications.ts"]) expect(lesen(f), f).not.toMatch(/look|lk-/i);
  });
});
