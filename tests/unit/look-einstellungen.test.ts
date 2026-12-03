import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Einstellungen in Unterseiten (T7) mit den Looks aus L4b: reine Aufteilung. Formulare, Texte und Server-Aktionen sind dieselben; die Übersicht verlinkt die Bereiche.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;
const DIR = "src/app/app/einstellungen";
const UNTERSEITEN = ["profil", "benachrichtigungen", "zahlung", "daten", "konto-loeschen"];
const seite = (n: string) => lesen(`${DIR}/${n ? n + "/" : ""}page.tsx`);

describe("Einstellungen: Übersicht und Unterseiten", () => {
  it("jede Unterseite gibt es, verlangt die Anmeldung mit eigenem Rücksprung und hat Rahmen samt Rücklink in beiden Looks", () => {
    for (const n of UNTERSEITEN) {
      expect(existsSync(path.join(root, DIR, n, "page.tsx")), n).toBe(true);
      expect(seite(n), n).toContain(`requireUser("/app/einstellungen/${n}")`);
      expect(seite(n), n).toContain("<EinstellungenUnterseite ");
      expect(zaehle(seite(n), "lookAn()"), n).toBe(1);
    }
    const look = lesen(`${DIR}/EinstellungenLook.tsx`);
    expect(look).toContain('data-testid="einstellungen-zurueck"');
  });
  it("die Übersicht verlinkt alle Bereiche, die Zahlungskarte nur bei eingeschaltetem Kartenmodell, und lädt keine Formulare", () => {
    const u = seite("");
    for (const n of UNTERSEITEN) expect(u, n).toContain(`"/app/einstellungen/${n}"`);
    expect(u).toContain('...(cardOn ? [{ href: "/app/einstellungen/zahlung"');
    expect(u).not.toMatch(/ProfileForm|PrefsForm|PushToggle|CardChange|DeleteAccountForm|getPrefs/);
  });
  it("jedes Formular steht auf genau einer Seite", () => {
    const alle = ["", ...UNTERSEITEN].map(seite).join("\n");
    for (const e of ["<ProfileForm ", "<PrefsForm ", "<PushToggle ", "<DeleteAccountForm />", "<CardChange "]) expect(zaehle(alle, e), e).toBe(1);
    expect(seite("profil")).toContain("<ProfileForm ");
    expect(seite("benachrichtigungen")).toContain("pushDa={pushEingerichtet()}");
    expect(seite("konto-loeschen")).toContain("<DeleteAccountForm />");
    expect(seite("daten")).toContain('href="/api/mein-konto/export"');
  });
  it("Zahlungskarte: ohne Kartenmodell zurück zur Übersicht; bei Zahlungen AUS kein Knopf, nur der Satz", () => {
    const z = seite("zahlung");
    expect(z).toContain('if (!(await cardPaymentsEnabled())) redirect("/app/einstellungen");');
    expect(z).toContain("data-testid=\"account-card-pausiert\"");
    expect(z).toContain('testId="account-card"');
  });
  it("nach dem Speichern wird der ganze Bereich neu geladen; die Verweise zeigen auf die passende Unterseite", () => {
    for (const f of ["src/server/actions.ts", "src/server/account-actions.ts"]) {
      expect(lesen(f), f).not.toContain('revalidatePath("/app/einstellungen");');
      expect(lesen(f), f).toContain('revalidatePath("/app/einstellungen", "layout");');
    }
    expect(lesen("src/app/spieler/[id]/page.tsx")).toContain('href="/app/einstellungen/profil"');
    expect(lesen("src/app/app/benachrichtigungen/page.tsx")).toContain('href="/app/einstellungen/benachrichtigungen"');
    expect(lesen("src/server/notifications.ts")).toContain('absoluteUrl("/app/einstellungen/benachrichtigungen")');
  });
  it("die Hilfe nennt in beiden Sprachen die Bereiche, in denen man Löschen und Datenexport heute findet", () => {
    const t = lesen("src/lib/hilfe-texte.ts");
    for (const satz of ["In den Einstellungen unter „Konto löschen“.", "unter „Meine Daten“ herunterladen", "In the settings under “Delete account”.", "under “My data”"]) expect(zaehle(t, satz), satz).toBe(2);
    expect(t).not.toMatch(/„Deine Daten“|“Your data”/);
    for (const titel of ["Konto löschen", "Meine Daten"]) expect(seite("")).toContain(`titel: "${titel}"`);
  });
  it("der Knopf der Benachrichtigungen sagt, was er speichert, und ist deutsch wie der Rest der Seite", async () => {
    const { translate } = await import("@/lib/i18n");
    expect(translate("de", "settings.savePrefs")).toBe("Benachrichtigungen speichern");
    expect(translate("en", "settings.savePrefs")).toBe("Save notifications");
    expect(seite("benachrichtigungen")).toContain("submitLabel={translate(DEFAULT_LOCALE, \"settings.savePrefs\")}");
    expect(seite("benachrichtigungen")).not.toContain("getLocale"); // keine halb englische Seite
    expect(lesen(`${DIR}/PrefsForm.tsx`)).toContain("<SubmitButton pending={pending}>{submitLabel}</SubmitButton>");
  });
  it("die Darstellung ist rein: keine Server-, DB- oder Formular-Importe", () => {
    const look = lesen(`${DIR}/EinstellungenLook.tsx`);
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/^import .*(ProfileForm|PrefsForm|PushToggle|CardChange|DeleteAccountForm)/m);
    expect(look).not.toMatch(/^"use client"/);
  });
});
