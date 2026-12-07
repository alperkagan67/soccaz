import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n";

// Paket L6 (Halle, Kalender): bei Schalter AUS bleibt die Seite Zeichen für Zeichen die bisherige; bei AN ändert sich nur der Rahmen. Formulare, Texte und Server-Aktionen sind in BEIDEN Zweigen dieselben Elemente.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Halle Kalender im Look (L6)", () => {
  const seite = lesen("src/app/halle/kalender/page.tsx");
  const look = lesen("src/app/halle/kalender/KalenderLook.tsx");
  const layout = lesen("src/app/halle/layout.tsx");

  it("eine Weiche; der bisherige Zweig steht wörtlich darunter", () => {
    expect(zaehle(seite, "await lookAn()")).toBe(1);
    expect(seite).toContain('<h1 className="text-2xl font-bold">{tr("halle.kal.titel")}</h1>');
    expect(seite).toContain('<div className="card space-y-4">');
    expect(seite).toContain('<h3 className="text-lg font-semibold">{tr("halle.kal.oeffnung")}</h3>');
    expect(seite).toContain('<h3 className="text-lg font-semibold">{tr("halle.kal.sperrzeiten")}</h3>');
    expect([MESSAGES.de["halle.kal.titel"], MESSAGES.de["halle.kal.oeffnung"], MESSAGES.de["halle.kal.sperrzeiten"]]).toEqual(["Öffnungszeiten und Sperrzeiten", "Öffnungszeiten", "Sperrzeiten"]); // deutscher Wortlaut unverändert
  });
  it("Formulare, Listen und Texte: je EINMAL gebildet, in beiden Zweigen benutzt", () => {
    for (const e of ["<OeffnungszeitenForm ", "<SperrzeitForm ", "<RemoveClosure ", 'data-testid="auf-anfrage"', 'data-testid="keine-sperren"']) expect(zaehle(seite, e), e).toBe(1);
    expect(zaehle(seite, "{oeffnungszeiten}")).toBe(2);
    expect(zaehle(seite, "{sperrzeiten}")).toBe(2);
  });
  it("Komposition ist reine Darstellung (keine Server-, DB-, Formular-Importe)", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/^import .*(KalenderForm|RemoveClosure|halle-kalender)/m);
    expect(look).not.toMatch(/^"use client"/);
  });
  it("Layout: Hülle INNEN um das Gate (Gate-Logik unverändert)", () => {
    expect(layout).toContain("<LookHuelle>");
    expect(layout).toMatch(/<LookHuelle>\s*<HallenBereichGate>\{children\}<\/HallenBereichGate>\s*<\/LookHuelle>/);
  });
  it("Formular und Aktionen ohne Look-Bezug", () => {
    for (const f of ["src/app/halle/kalender/KalenderForm.tsx", "src/app/halle/kalender/RemoveClosure.tsx", "src/lib/halle-kalender.ts"]) expect(lesen(f), f).not.toMatch(/look|lk-/i);
  });
});
