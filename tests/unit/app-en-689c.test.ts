import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { LookKopf } from "@/components/look/LookBausteine";

// Backlog 689c: die Vorlese-Namen „Socaz Startseite“ (Kopfleiste) und „Dein Stand“ (Seitenkopf von /app) folgen der Sprache; Deutsch bleibt wortgleich.
const de = MESSAGES.de as Record<string, string>;
const en = MESSAGES.en as Record<string, string>;
const quelle = (pfad: string) => readFileSync(pfad, "utf8");

describe("689c: Vorlese-Namen folgen der Sprache", () => {
  it("Texte stehen in beiden Sprachen", () => {
    expect([de["nav.home"], de["app.yourStatus"]]).toEqual(["Socaz Startseite", "Dein Stand"]);
    expect([en["nav.home"], en["app.yourStatus"]]).toEqual(["Socaz home page", "Your status"]);
  });

  it("PageHeader und LookKopf nehmen die Beschriftung an; es gibt keinen deutschen Standardwert", () => {
    expect(renderToStaticMarkup(createElement(PageHeader, { title: "x", stand: "s", standLabel: "Your status" }))).toContain('aria-label="Your status"');
    expect(renderToStaticMarkup(createElement(LookKopf, { titel: "x", stand: "s", standLabel: "Your status" }))).toContain('aria-label="Your status"');
    for (const f of ["src/components/ui/PageHeader.tsx", "src/components/look/LookBausteine.tsx"]) expect(quelle(f), f).not.toContain('standLabel = "Dein Stand"');
    expect(quelle("src/components/look/LookBausteine.tsx")).toContain("standLabel: string; aktion?:");
  });

  it.each(["src/app/app/page.tsx", "src/app/app/MeineSpieleLook.tsx", "src/app/app/TurnierDashboard.tsx", "src/app/app/TurnierDashboardLook.tsx"])("%s reicht die Beschriftung durch", (pfad) => {
    expect(quelle(pfad)).toMatch(/standLabel=\{(t|tr)\("app\.yourStatus"\)\}/);
  });

  it("Kopfleiste nutzt den Text der Sprache", () => {
    expect(quelle("src/components/Header.tsx")).toContain('aria-label={t("nav.home")}');
  });
});
