import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// L9: Admin im neuen Look (Schalter look_start_enabled, Standard AUS). Bei AUS bleibt der Admin-Bereich Zeichen für Zeichen der bisherige; bei AN kommen Hülle, Seitenleiste und die Übersicht im Look.
// Die Rechteprüfung der Navigation bleibt im Server-Layout (canUser je Punkt); die Seiten selbst behalten ihre requirePermission-Aufrufe.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const layout = lesen("src/app/admin/layout.tsx");
const nav = lesen("src/app/admin/AdminNav.tsx");
const uebersicht = lesen("src/app/admin/page.tsx");
const look = lesen("src/app/admin/AdminUebersichtLook.tsx");
const css = lesen("src/app/admin/admin-look.css");

describe("Admin-Layout: Weiche und Rechte", () => {
  it("die Hülle steht einmal außen; die Weiche sitzt an einer Stelle", () => {
    expect(layout.match(/<LookHuelle>/g)).toHaveLength(1);
    expect(layout).toContain("const imLook = await lookAn();");
    expect(layout).toContain('data-admin-look={imLook ? "" : undefined}');
    expect(layout.match(/\{imLook \? \(/g)).toHaveLength(1);
  });
  it("die Rechteprüfung bleibt unverändert und gilt für beide Darstellungen (eine Liste)", () => {
    expect(layout).toContain("const erlaubt = NAV.filter((n) => canUser(user, n.permission));");
    expect(layout).toContain('const user = await requirePermission("dashboard");');
    expect(layout).toContain('const openVenueRequests = canUser(user, "booking") ? await countVenueRequests() : 0;');
    expect(layout).toContain('const openDisputes = can(user.role, "admin") ? await countOpenDisputes() : 0;');
    expect(nav.replace(/\/\/.*$/gm, "")).not.toMatch(/canUser|can\(|requirePermission|permission/); // die Navigation entscheidet nichts über Rechte (Kommentare ausgenommen)
  });
  it("jeder Menüpunkt behält Pfad, Wort und Berechtigung", () => {
    for (const z of [
      '{ href: "/admin", label: "Übersicht", permission: "dashboard" }',
      '{ href: "/admin/nutzer", label: "Nutzer", permission: "admin" }',
      '{ href: "/admin/moderation", label: "Moderation", permission: "moderation" }',
      '{ href: "/admin/finanzen", label: "Finanzen", permission: "finance" }',
      '{ href: "/admin/buchungen", label: "Buchungen", permission: "booking" }',
      '{ href: "/admin/hallen", label: "Hallen", permission: "booking" }',
      '{ href: "/admin/beweis", label: "Beweise", permission: "owner" }',
      '{ href: "/admin/einstellungen", label: "Einstellungen", permission: "owner" }',
    ]) expect(layout, z).toContain(z);
  });
  it("der Zweig für AUS ist die bisherige Navigation wörtlich (Markup, Klassen, Zähler mit denselben Kennungen)", () => {
    for (const t of [
      '<div className="space-y-4" data-admin-look={imLook ? "" : undefined}>',
      '<nav aria-label="Admin-Bereich" className="-mx-1 flex flex-wrap gap-1 border-b border-line pb-2 text-sm">',
      '<Link key={n.href} href={n.href} className="rounded-md px-3 py-1.5 text-muted hover:bg-panel hover:text-ink">',
      '<span className="ml-1 rounded-full bg-ink px-1.5 py-0.5 text-xs text-bg" data-testid="open-venue-requests">{openVenueRequests}<span className="sr-only"> offene Hallen-Anfragen</span></span>',
      '<span className="ml-1 rounded-full bg-ink px-1.5 py-0.5 text-xs text-bg" data-testid="open-disputes-badge">{openDisputes}</span>',
    ]) expect(layout, t).toContain(t);
  });
  it("im Look tragen die Zähler dieselben Kennungen, der aktive Punkt trägt aria-current", () => {
    expect(layout).toContain('testId: "open-venue-requests"');
    expect(layout).toContain('testId: "open-disputes-badge"');
    expect(nav).toContain('aria-label="Admin-Bereich"');
    expect(nav).toContain('aria-current={aktiv(pfad, p.href) ? "page" : undefined}');
    expect(nav).toContain('data-testid={p.zaehler.testId}');
  });
});

describe("AdminNav: aktiver Punkt", () => {
  // dieselbe Regel wie in AdminNav.tsx (aktiv): die Übersicht nur exakt, alle anderen auch für Unterseiten
  const aktiv = (pfad: string, href: string) => (href === "/admin" ? pfad === "/admin" : pfad === href || pfad.startsWith(`${href}/`));
  it("Übersicht nur auf /admin, Unterseiten markieren ihren Bereich", () => {
    expect(nav).toContain('if (href === "/admin") return pfad === "/admin";');
    expect(nav).toContain("return pfad === href || pfad.startsWith(`${href}/`);");
    expect(aktiv("/admin", "/admin")).toBe(true);
    expect(aktiv("/admin/nutzer", "/admin")).toBe(false);
    expect(aktiv("/admin/finanzen/turnier/abc", "/admin/finanzen")).toBe(true);
    expect(aktiv("/admin/finanzen", "/admin/nutzer")).toBe(false);
  });
});

describe("Übersicht", () => {
  it("die Weiche steht vor dem bisherigen Zweig; der bisherige Zweig steht wörtlich", () => {
    expect(uebersicht).toContain("if (await lookAn()) return <AdminUebersichtLook aufgaben={{ disputed, refunds: refundTournaments, stale }} stats={stats} />;");
    expect(uebersicht.indexOf("if (await lookAn())")).toBeLessThan(uebersicht.indexOf('<h1 className="text-2xl font-bold">Admin</h1>'));
    for (const t of ['<h1 className="text-2xl font-bold">Admin</h1>', 'data-testid="aufgabe-turnier-erstattung"', '<p className="card text-muted">Nichts zu tun.</p>']) expect(uebersicht, t).toContain(t);
  });
  it("die Rechte der Übersicht bleiben: Erstattungen nur mit Berechtigung finance, Seite nur mit dashboard", () => {
    expect(uebersicht).toContain('canUser(user, "finance") ? await listTournamentsWithFailedRefunds() : []');
    expect(uebersicht).toContain('requirePermission("dashboard")');
  });
  it("die Darstellung im Look holt keine Daten und stellt nichts Neues fest (nur Darstellung)", () => {
    expect(look).not.toMatch(/@\/server\//);
    expect(look).not.toMatch(/process\.env|fetch\(|dangerouslySetInnerHTML/);
    for (const t of ["Streitfall", "Erstattung gescheitert", "Ohne Ergebnis", 'data-testid="aufgabe-turnier-erstattung"', "Nichts zu tun."]) expect(look, t).toContain(t);
  });
});

describe("admin-look.css", () => {
  const regeln = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selektoren = [...regeln.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith("@media"));
  it("jeder Selektor steht unter dem Admin-Marker oder trägt die Klasse .lk-admin-", () => {
    expect(selektoren.length).toBeGreaterThan(5);
    for (const s of selektoren) expect(s, s).toMatch(/^\[data-admin-look\]|^\.lk-admin-/);
  });
  it("keine festen Farben, keine Animation, keine fremde Adresse; nur Variablen der Haut", () => {
    expect(regeln).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|rgba\(|hsl\(/);
    expect(regeln).not.toMatch(/animation|transition|@keyframes|url\(/);
  });
  it("die Seitenleiste gilt erst ab 1024 px", () => {
    expect(regeln).toContain("@media (min-width: 1024px)");
    expect(regeln).toMatch(/@media \(min-width: 1024px\) \{[^@]*\[data-admin-look\] \{/);
  });
});

describe("keine festen Farben im Admin-Bereich und andere Seiten unberührt", () => {
  it("src/app/admin enthält keine Hex-Farben (alles läuft über die Variablen der Haut)", () => {
    const dateien = ["layout.tsx", "page.tsx", "AdminNav.tsx", "AdminUebersichtLook.tsx", "nutzer/page.tsx", "nutzer/UserActions.tsx", "moderation/page.tsx", "moderation/ModerationButtons.tsx", "protokoll/page.tsx"];
    for (const d of dateien) expect(lesen(`src/app/admin/${d}`), d).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  it("Nutzer, Moderation und Protokoll bleiben Zeichen für Zeichen (keine Look-Bezüge, nur die Haut aus dem Layout)", () => {
    for (const d of ["nutzer/page.tsx", "nutzer/UserActions.tsx", "moderation/page.tsx", "protokoll/page.tsx"]) expect(lesen(`src/app/admin/${d}`), d).not.toMatch(/components\/look|data-look|look-schalter|lookAn/);
  });
  it("gemeinsame Look-Dateien sind nicht angefasst: kein Bezug zu admin in look.css und globals.css", () => {
    expect(lesen("src/components/look/look.css")).not.toMatch(/admin/);
    expect(lesen("src/app/globals.css")).not.toMatch(/data-admin-look|lk-admin/);
  });
});
