import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Review H1 (Profile privat): Die Frage "ist dieses Profil für Gäste sichtbar?" beantwortet EINE Regel (profil-sicht.ts: istGastSichtbar / gastSichtbarWhere / gastSichtbarSpalte):
// offen, freigegeben, nicht gesperrt, eingerichtet. Das rohe Flag (profileGuestVisible, im Roh-SQL profile_guest_visible) gehört nur dorthin, wo der Eigentümer es selbst liest oder schreibt.
// Die Ausnahmen gelten ZEILENWEISE: eine Zeile ist erlaubt, wenn sie (ohne Einrückung) mit dem angegebenen Anfang beginnt.
const ERLAUBT: [datei: string, zeilenanfang: string][] = [
  ["src/server/profil-sicht.ts", "type Zeile = { profilePublic"], // die Regel selbst
  ["src/server/profil-sicht.ts", "export const istGastSichtbar"],
  ["src/server/profil-sicht.ts", "export const gastSichtbarWhere"],
  ["src/app/app/einstellungen/profil/page.tsx", "const profilForm = <ProfileForm"], // Eigentümer: Einstellungen
  ["src/server/account.ts", "const [vorher] = await tx.select({ gast: users.profileGuestVisible"], // Eigentümer: Speichern der Wahl
  ["src/server/account.ts", ".set({ name, city: input.city"],
  ["src/server/account.ts", "await audit(userId, \"profile.update\", \"user\", userId, { after: { city"],
  ["src/server/account.ts", "const [u] = await tx.select({ pub: users.profilePublic, gast: users.profileGuestVisible"],
  ["src/server/account.ts", "await tx.update(users).set({ profileGuestVisible: e.gast"],
  ["src/server/account.ts", "await audit(userId, \"profile.update\", \"user\", userId, { after: { profileGuestVisible: e.gast }"],
  ["src/server/account.ts", ".select({ id: users.id, email: users.email"], // Datenexport des Eigentümers
  ["src/server/account.ts", "profileGuestVisible: false,"], // Konto löschen: Wert zurücksetzen
  ["src/server/actions.ts", "profileGuestVisible: gastWahl.gast,"], // Anmeldung: die Wahl schreiben
  ["src/server/media.ts", "const [owner] = await db.select({ profilePublic: users.profilePublic, profileGuestVisible"], // lädt das Flag und reicht es an istGastSichtbar
];
const RUECK = String.fromCharCode(92);
function dateien(d: string, out: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) dateien(p, out);
    else if (n.endsWith(".ts") || n.endsWith(".tsx")) out.push(p.split(RUECK).join("/"));
  }
  return out;
}
function funde(erlaubt: [string, string][]): string[] {
  const out: string[] = [];
  for (const dir of ["src/server", "src/app", "src/lib", "src/components"]) {
    for (const f of dateien(dir)) {
      readFileSync(f, "utf8").split("\n").forEach((z, i) => {
        if (!/profileGuestVisible|profile_guest_visible/.test(z)) return;
        if (!erlaubt.some(([d, a]) => d === f && z.trim().startsWith(a))) out.push(`${f}:${i + 1}`);
      });
    }
  }
  return out;
}

describe("Gäste-Freigabe: eine Regel", () => {
  it("kein rohes profileGuestVisible / profile_guest_visible außerhalb der erlaubten Zeilen", () => {
    expect(funde(ERLAUBT)).toEqual([]);
  });
  it("jede erlaubte Zeile gibt es wirklich (kein toter Eintrag, der später etwas anderes durchwinkt)", () => {
    for (const [d, a] of ERLAUBT) {
      const treffer = readFileSync(d, "utf8").split("\n").filter((z) => z.trim().startsWith(a) && /profileGuestVisible|profile_guest_visible/.test(z));
      expect(treffer.length, `${d}: ${a}`).toBeGreaterThan(0);
    }
  });
  it("Gegenprobe: ohne die Ausnahmen schlägt der Scan an (er sieht die Stellen)", () => {
    expect(funde([]).length).toBeGreaterThanOrEqual(ERLAUBT.length);
  });
  it("die Spalte ist boolean und nie null (coalesce)", () => {
    expect(readFileSync("src/server/profil-sicht.ts", "utf8")).toContain("coalesce(${gastSichtbarWhere()}, false)");
  });
});
