import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Review H1 (Profile privat): Die Frage "ist dieses Profil für Gäste sichtbar?" beantwortet EINE Regel (profil-sicht.ts: istGastSichtbar / gastSichtbarWhere / gastSichtbarSpalte):
// offen, freigegeben, nicht gesperrt, eingerichtet. Das rohe Flag profileGuestVisible gehört nur dorthin, wo der Eigentümer es selbst liest oder schreibt.
const ERLAUBT = [
  "src/server/profil-sicht.ts", // die Regel selbst
  "src/server/account.ts", // Eigentümer: Speichern, Export, Löschen
  "src/server/actions.ts", // Anmeldung: Wahl schreiben
  "src/server/media.ts", // lädt das Flag und reicht es an istGastSichtbar
  "src/app/app/einstellungen/profil/page.tsx", // Eigentümer: Einstellungen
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

describe("Gäste-Freigabe: eine Regel", () => {
  it("kein rohes profileGuestVisible außerhalb der erlaubten Stellen", () => {
    const funde: string[] = [];
    for (const dir of ["src/server", "src/app", "src/lib", "src/components"]) {
      for (const f of dateien(dir)) {
        if (ERLAUBT.includes(f)) continue;
        readFileSync(f, "utf8").split("\n").forEach((z, i) => {
          // profiles.ts reicht der Eigentümer-Sicht das Feld durch (Einstellungsseite); alles andere nutzt die Regel
          if (z.includes("profileGuestVisible") && !(f === "src/server/profiles.ts" && z.includes("profileGuestVisible: user.profileGuestVisible"))) funde.push(`${f}:${i + 1}`);
        });
      }
    }
    expect(funde).toEqual([]);
  });
  it("die Spalte ist boolean und nie null (coalesce)", () => {
    expect(readFileSync("src/server/profil-sicht.ts", "utf8")).toContain("coalesce(${gastSichtbarWhere()}, false)");
  });
});
