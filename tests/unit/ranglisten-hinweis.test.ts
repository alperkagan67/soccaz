import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Entscheid Orchestrator 07.12.: Der Hinweis am Häkchen „In Ranglisten anzeigen“ nennt, was die Ranglisten zeigen (Wertung, Spiele, Tore).
const form = readFileSync("src/app/app/einstellungen/ProfileForm.tsx", "utf8").replace(/\r\n/g, "\n");
const hinweis = form.slice(form.indexOf("In Ranglisten anzeigen\n"), form.indexOf("Ausgeschaltet fehlst du dort."));

describe("Hinweis „In Ranglisten anzeigen“", () => {
  it("nennt Wertung, Spiele und Tore", () => {
    expect(hinweis).toContain("mit Wertung, Spielen und Toren");
  });
  it("behält Namen, Link-Hinweis und die Folge des Ausschaltens", () => {
    expect(hinweis).toContain("Dein Name steht dann");
    expect(hinweis).toContain("bei privatem Profil ohne Link zu deinem Profil");
    expect(form).toContain("Ausgeschaltet fehlst du dort.");
  });
});
