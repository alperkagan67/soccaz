import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// Paket 5a-1: Hülle für Teams, Spiele und Spieler (Schalter look_start_enabled). AUS = die Kinder unverändert, AN = LookSeite mit Kindern und kompakter Look-Fußzeile.
const zustand = vi.hoisted(() => ({ an: false }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => zustand.an }));
vi.mock("@/components/look/LookSeite", () => ({ LookSeite: function LookSeite({ children }: { children: ReactNode }) { return children; } }));
vi.mock("@/components/look/LookFuss", () => ({ LookFuss: function LookFuss() { return null; } }));

import { LookHuelle } from "@/components/look/LookHuelle";

const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const BEREICHE = ["teams", "spiele", "spieler"];

function namen(knoten: ReactNode, aus: string[] = []): string[] {
  if (!knoten || typeof knoten !== "object") return aus;
  if (Array.isArray(knoten)) {
    knoten.forEach((k) => namen(k, aus));
    return aus;
  }
  const el = knoten as { type?: unknown; props?: { children?: ReactNode } };
  if (typeof el.type === "function") aus.push((el.type as { name: string }).name);
  else if (typeof el.type === "string") aus.push(el.type);
  namen(el.props?.children, aus);
  return aus;
}

describe("LookHuelle: Weiche des Schalters", () => {
  beforeEach(() => {
    zustand.an = false;
  });
  it("AUS (Standard): genau die Kinder, ohne Hülle, Marker und Fußzeile", async () => {
    const kind = { type: "main", props: { children: "x" } } as unknown as ReactNode;
    const ergebnis = await LookHuelle({ children: kind });
    expect(namen(ergebnis)).toEqual(["main"]);
    expect(namen(ergebnis)).not.toContain("LookSeite");
  });
  it("AN: LookSeite mit den Kindern und der kompakten Look-Fußzeile", async () => {
    zustand.an = true;
    const kind = { type: "main", props: { children: "x" } } as unknown as ReactNode;
    const gefunden = namen(await LookHuelle({ children: kind }));
    expect(gefunden).toContain("LookSeite");
    expect(gefunden).toContain("main");
    expect(gefunden).toContain("LookFuss");
    const huelle = lesen("src/components/look/LookHuelle.tsx");
    expect(huelle).toContain("<LookFuss kompakt />");
    // Backlog 633: die Kinder sind eingeklammert, damit Reacts Verstecken eines Activity-Abschnitts nicht auf die Fußzeile übergreift; die Klammer erzeugt keinen Kasten
    expect(huelle).toContain("<div data-look-inhalt>{children}</div>");
    expect(lesen("src/components/look/look.css")).toContain(".look > [data-look-inhalt] { display: contents; }");
  });
});

describe("Segment-Layouts", () => {
  it("Teams, Spiele und Spieler sind je ein kleines Layout mit der Hülle; die Seiten selbst sind unverändert (keine Look-Bezüge)", () => {
    for (const b of BEREICHE) {
      const l = lesen(`src/app/${b}/layout.tsx`);
      expect(l, b).toContain("<LookHuelle>{children}</LookHuelle>");
      expect(l, b).toContain('from "@/components/look/LookHuelle"');
    }
    for (const seite of ["src/app/spiele/[id]/page.tsx", "src/app/spieler/[id]/page.tsx"] /* seit Paket L7b tragen beide die Weiche (look-schalter erlaubt, Pin in look-detail.test.ts); Look-Komponenten und data-look bleiben verboten */) {
      expect(lesen(seite), seite).not.toMatch(/components\/look|data-look\b/);
    }
  });
  it("die Hülle ist nur Hülle: kein eigenes Aussehen, keine Daten, keine Texte (Aussehen kommt aus look.css über den Marker)", () => {
    const h = lesen("src/components/look/LookHuelle.tsx");
    expect(h).not.toMatch(/className|style=|@\/server\/(?!look-schalter)/);
  });
  it("ausgeschlossene Bereiche sind nicht angefasst: Druckseite, Wurzel-Layout (Halle: seit Paket L6 mit Hülle, Pin in look-halle-kalender.test.ts; Admin: eigener Look-Block, Paket L9, tests/unit/look-admin.test.ts)", () => {
    for (const f of ["src/app/layout.tsx"]) expect(lesen(f), f).not.toContain("LookHuelle");
    expect(lesen("src/app/turniere/[id]/druck/page.tsx")).not.toContain("LookHuelle");
  });
});

describe("Paket 5a-2: Turniere und die übrigen Bereiche", () => {
  const REST = ["rangliste", "ligen", "lobby", "suche", "mitspieler", "matchmaking", "profitag"];
  it("die Layouts der übrigen Bereiche tragen die Hülle AUSSEN und die Sperre (BereichGate) unverändert innen", () => {
    for (const b of REST) {
      const l = lesen(`src/app/${b}/layout.tsx`);
      expect(l, b).toContain("<BereichGate>{children}</BereichGate>"); // Zeile des Wächters turnier-only-wachter bleibt wörtlich
      expect(l.indexOf("<LookHuelle>"), b).toBeGreaterThan(-1);
      expect(l.indexOf("<LookHuelle>"), `${b}: Hülle außen`).toBeLessThan(l.indexOf("<BereichGate>"));
      expect(l.indexOf("</BereichGate>"), `${b}: Hülle schließt außen`).toBeLessThan(l.indexOf("</LookHuelle>"));
    }
  });
  it("Turnierliste und Turnierseite: die Haupt-Rückgaben stehen in der Hülle (die neutrale Seite bei ungültigem Link bleibt unverändert), die Druckseite nicht", () => {
    const liste = lesen("src/app/turniere/page.tsx");
    expect(liste).toContain("<LookHuelle>");
    expect(liste).toContain("</LookHuelle>");
    const seite = lesen("src/app/turniere/[id]/page.tsx");
    expect(seite).toContain("if (!data) return <EinladungUngueltig />;"); // die neutrale Seite bleibt Zeichen für Zeichen (Wächter turnier-token: kein Existenz-Orakel); sie ist noch hell (5b)
    expect(seite.match(/<LookHuelle>/g)).toHaveLength(1);
    expect(seite.match(/<\/LookHuelle>/g)).toHaveLength(1);
    expect(seite).toContain("redirect(`/willkommen?next="); // die Weiterleitung bleibt vor der Hülle
    expect(lesen("src/app/turniere/[id]/druck/page.tsx")).not.toContain("LookHuelle");
  });
});

describe("Paket 5a: Anpassungen für die dunkle Haut (look.css)", () => {
  const css = lesen("src/components/look/look.css");
  const teil = css.slice(css.indexOf("Paket 5a: Hülle"));
  it("nur Regeln unter .look (kein Selektor trifft die Seiten global), keine Bewegung", () => {
    expect(teil.length).toBeGreaterThan(200);
    expect(teil).not.toMatch(/animation|@keyframes|transition/);
    const zeilen = teil.split("\n").filter((z) => /^(\.|@layer)/.test(z));
    expect(zeilen.length).toBeGreaterThan(5);
    for (const z of zeilen) expect(z.startsWith(".look") || z.startsWith("@layer utilities { .look"), z).toBe(true);
  });
  it("Nachtrag: Melden-Knopf 44 px, Kaderzeile bricht um statt zu kürzen", () => {
    for (const t of [".look a.underline, .look button.underline { display: inline-flex;", "button.text-xs.underline { min-height: 2.75rem;", '[data-testid="player-row-name"] { white-space: normal;', '[data-testid="member"] > div:first-child { flex-wrap: wrap;']) expect(teil, t).toContain(t);
  });
  it("Live-Punkt auf der Spielseite: nur bei laufendem Spiel „Live“, sonst „Verbunden“ (Bestandsfehler: stand auch bei beendeten Spielen)", () => {
    const s = lesen("src/app/spiele/[id]/page.tsx");
    expect(s).toContain('verbundenText={phase === "live" ? undefined : "● Verbunden"}');
    expect(s).not.toContain('phase === "upcoming" || phase === "cancelled" ? "● Verbunden"');
  });
  it("Chips, Captain-Pille, Tippflächen, Suchfeld und Titel der Team-Karte sind abgedeckt", () => {
    for (const t of ['[data-tier="kreide"]', '[data-testid="form"] > span', 'span.text-sm.text-muted:not([data-testid])', "@layer utilities { .look .btn { min-height: 2.75rem !important;", 'form[role="search"] .field', '[data-testid="team-card-name"]']) expect(teil, t).toContain(t);
  });
});

describe("Paket 5a-3a: spiel/[token] und die /app-Unterseiten", () => {
  const MIT_SPERRE = ["spiel", "app/privatspiel", "app/suche"];
  const OHNE_SPERRE = ["app/benachrichtigungen", "app/einstellungen", "app/teams", "app/turniere"];
  it("Layouts mit Sperre: Hülle außen, BereichGate unverändert innen", () => {
    for (const b of MIT_SPERRE) {
      const l = lesen(`src/app/${b}/layout.tsx`);
      expect(l, b).toContain("<BereichGate>{children}</BereichGate>");
      expect(l.indexOf("<LookHuelle>"), b).toBeGreaterThan(-1);
      expect(l.indexOf("<LookHuelle>"), `${b}: Hülle außen`).toBeLessThan(l.indexOf("<BereichGate>"));
    }
  });
  it("Layouts ohne Sperre sind nur die Hülle; /app (Startseite) bleibt bei seiner eigenen LookSeite und bekommt KEIN Layout (sonst doppelt)", () => {
    for (const b of OHNE_SPERRE) expect(lesen(`src/app/${b}/layout.tsx`), b).toContain("<LookHuelle>{children}</LookHuelle>");
    expect(existsSync(path.join(root, "src/app/app/layout.tsx"))).toBe(false);
    expect(lesen("src/app/app/page.tsx")).toContain("LookSeite");
  });
  it("die Seiten selbst bleiben unverändert (keine Look-Bezüge in den Unterseiten) und die Druckansicht trägt keine eigene Hülle (Druck setzt look.css auf Weiß zurück)", () => {
    for (const s of ["src/app/app/benachrichtigungen/page.tsx", "src/app/app/einstellungen/page.tsx", "src/app/app/teams/neu/page.tsx", "src/app/app/turniere/neu/fertig/[id]/page.tsx", "src/app/spiel/[token]/page.tsx"]) {
      expect(lesen(s), s).not.toMatch(/LookHuelle|data-look/);
    }
    expect(lesen("src/components/look/look.css")).toContain("@media print");
  });
});
