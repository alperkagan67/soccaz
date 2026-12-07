import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 679: Die untere Hauptnavigation (BottomNav) und die Ungelesen-Zahl an der Glocke (unread-badge) haben mindestens 14 px (text-sm statt text-xs).
const nav = readFileSync("src/components/BottomNav.tsx", "utf8");
const kopf = readFileSync("src/components/Header.tsx", "utf8");
const klein = (z: string): boolean => /\btext-xs\b|\btext-\[(?:[0-9]|1[0-3])px\]/.test(z);
const zeilen = (t: string, muster: string): string[] => t.split("\n").filter((z) => z.includes(muster));

describe("Untere Hauptnavigation: 14 px", () => {
  it("kein Eintrag und kein Mittelknopf hat text-xs", () => {
    const treffer = nav.split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => klein(z)).map(([n]) => n);
    expect(treffer).toEqual([]);
  });
  it("die normalen Einträge richten die Icons oben aus (justify-start mit festem oberen Abstand), nicht mittig: ein- und zweizeilige Beschriftungen haben dieselbe Icon-Linie", () => {
    const eintrag = zeilen(nav, "relative flex min-h-14");
    expect(eintrag.length).toBe(1);
    const klassen = eintrag[0].split(" ");
    expect(klassen).toContain("justify-start");
    expect(klassen).toContain("pt-1.5");
    expect(klassen).not.toContain("justify-center");
  });
  it("jede Beschriftung ist zentriert (zweizeilige stehen mittig unter dem Icon)", () => {
    for (const z of zeilen(nav, "min-h-14")) expect(z, z).toContain("text-center");
  });
  it("die Einträge (Link mit min-h-14) und der Mittelknopf setzen text-sm", () => {
    const eintraege = zeilen(nav, "min-h-14");
    expect(eintraege.length).toBe(2); // normaler Eintrag und Mittelknopf
    for (const z of eintraege) expect(z, z).toContain("text-sm");
  });
});

describe("Ungelesen-Zahl an der Glocke: 14 px", () => {
  const badge = zeilen(kopf, 'data-testid="unread-badge"');
  it("die Zahl hat text-sm und kein text-xs", () => {
    expect(badge.length).toBe(1);
    expect(klein(badge[0]), badge[0]).toBe(false);
    expect(badge[0]).toContain("text-sm");
  });
  it("die Zahl bleibt lesbar breit (min-w mindestens 5 = 20 px) und kappt bei 9+", () => {
    expect(badge[0]).toMatch(/\bmin-w-(?:5|6|7)\b/);
    expect(kopf).toMatch(/9\+/);
  });
});

describe("Gegenprobe", () => {
  it("text-xs und feste Schrift unter 14 px werden erkannt", () => {
    expect(klein('<a className="flex text-xs">')).toBe(true);
    expect(klein('<a className="text-[11px]">')).toBe(true);
    expect(klein('<a className="flex text-sm">')).toBe(false);
  });
});

// Englisch: „Tournaments“ ist bei 14 px in einer Spalte von 72 px zu breit; die Leiste hat einen eigenen Schlüssel mit weicher Trennstelle (U+00AD), Überschrift/Kopfleiste behalten den glatten Text.
import { MESSAGES } from "../../src/lib/i18n";
const layout = readFileSync("src/app/layout.tsx", "utf8");
describe("Englisch: weiche Trennstelle nur in der Leiste", () => {
  it("der Leistenschlüssel hat im Englischen genau eine Trennstelle, geschrieben als Escape, ohne sie ist es „Tournaments“", () => {
    const en = MESSAGES.en["nav.tournamentsBar"];
    expect(en.split("\u00AD").length - 1).toBe(1);
    expect(en.replace("\u00AD", "")).toBe("Tournaments");
    expect(en).toBe("Tour\u00ADnaments");
  });
  it("Deutsch hat keine Trennstelle (einzeilig)", () => {
    expect(MESSAGES.de["nav.tournamentsBar"]).toBe("Turniere");
  });
  it("der Quelltext von i18n.ts enthält das Zeichen nicht unsichtbar, nur als Escape", () => {
    expect(readFileSync("src/lib/i18n.ts", "utf8")).not.toContain("\u00AD");
  });
  it("der Schlüssel nav.tournaments (Kopfleiste) bleibt ohne Trennstelle", () => {
    expect(MESSAGES.en["nav.tournaments"]).toBe("Tournaments");
    expect(MESSAGES.de["nav.tournaments"]).toBe("Turniere");
  });
  it("die untere Leiste bekommt den Leistenschlüssel, die Kopfleiste nicht", () => {
    expect(layout).toContain('tournaments: t("nav.tournamentsBar")');
    expect(kopf).toContain('t("nav.tournaments")');
    expect(kopf).not.toContain("tournamentsBar");
  });
});

// Deutsch: „Teamspiel“ und „Privatspiel“ standen bei 360 px nur 4 px auseinander; eigene Leistenschlüssel mit weicher Trennstelle (U+00AD) und 4 px Innenabstand, der Umbruch entsteht nur bei Platzmangel.
describe("Deutsch: Teamspiel und Privatspiel brechen bei Platzmangel", () => {
  it("die Leistenschlüssel haben im Deutschen genau eine Trennstelle; ohne sie stehen dort 'Teamspiel' und 'Privatspiel'", () => {
    expect(MESSAGES.de["nav.teamGameBar"]).toBe("Team\u00ADspiel");
    expect(MESSAGES.de["nav.privateGameBar"]).toBe("Privat\u00ADspiel");
    expect(MESSAGES.de["nav.teamGameBar"].replace("\u00AD", "")).toBe(MESSAGES.de["nav.teamGame"]);
    expect(MESSAGES.de["nav.privateGameBar"].replace("\u00AD", "")).toBe(MESSAGES.de["nav.privateGame"]);
  });
  it("Englisch bleibt glatt, die Überschriften behalten die Schlüssel nav.teamGame/nav.privateGame ohne Trennstelle", () => {
    expect(MESSAGES.en["nav.teamGameBar"]).toBe("Team game");
    expect(MESSAGES.en["nav.privateGameBar"]).toBe("Private game");
    for (const k of ["nav.teamGame", "nav.privateGame"] as const) for (const l of ["de", "en"] as const) expect(MESSAGES[l][k]).not.toContain("\u00AD");
  });
  it("die untere Leiste nutzt die Leistenschlüssel, die Kopfleiste nicht", () => {
    expect(layout).toContain('teamGame: t("nav.teamGameBar")');
    expect(layout).toContain('privateGame: t("nav.privateGameBar")');
    expect(kopf).not.toContain("GameBar");
  });
  it("die normalen Einträge haben 4 px waagerechten Innenabstand (px-1), sonst bricht ein einzelnes Wort nicht", () => {
    const eintrag = zeilen(nav, "relative flex min-h-14");
    expect(eintrag[0].split(" ")).toContain("px-1");
  });
});

// Die feste Hauptaktions-Leiste (PageHeader) sitzt über der unteren Navigation; deren Höhe schwankt (56 bis 86 px je nach Umbruch), daher EINE Quelle: die Navigation misst sich und setzt --bottomnav-h.
const kopfzeile = readFileSync("src/components/ui/PageHeader.tsx", "utf8");
describe("Nav-Höhe als eine Quelle (--bottomnav-h)", () => {
  it("die Navigation setzt --bottomnav-h aus ihrer eigenen Höhe (messen und beobachten) und räumt beim Entfernen auf", () => {
    expect(nav).toContain("--bottomnav-h");
    expect(nav).toContain("ResizeObserver");
    expect(nav).toContain("removeProperty");
  });
  it("die Aktionsleiste rechnet mit der Variablen, Rückfall 3.5rem plus Sicherheitsabstand, und hat keine feste Höhe mehr", () => {
    const zeile = zeilen(kopfzeile, "fixed inset-x-0")[0] ?? "";
    expect(zeile).not.toBe("");
    expect(zeile).toContain("var(--bottomnav-h,calc(3.5rem+env(safe-area-inset-bottom)))");
    expect(zeile).not.toContain("bottom-[calc(3.5rem");
  });
});

// Folgepunkte der höheren Navigation: Überstand des Mittelknopfs (--bottomnav-over), Seitenende (Footer, PageShell), scroll-padding, Aktionsleiste.
const css = readFileSync("src/app/globals.css", "utf8");
const fuss = readFileSync("src/components/Footer.tsx", "utf8");
const huelle = readFileSync("src/components/ui/PageShell.tsx", "utf8");
const NL = String.fromCharCode(10);
describe("Navigation: Überstand des Mittelknopfs und freies Seitenende", () => {
  it("die Navigation misst den Überstand des Mittelknopfs und setzt --bottomnav-over; der Mittelknopf trägt data-nav-mitte", () => {
    expect(nav).toContain("--bottomnav-over");
    expect(nav).toContain("data-nav-mitte");
  });
  it("die Aktionsleiste: oben 12 px, unten 12 px plus Überstand, sitzt auf der Navigation (kein py-3 mehr)", () => {
    const zeile = zeilen(kopfzeile, "fixed inset-x-0")[0] ?? "";
    expect(zeile).toContain("pb-[calc(0.75rem+var(--bottomnav-over,1rem))]");
    expect(zeile.split(" ")).toContain("pt-3");
    expect(zeile.split(" ")).not.toContain("py-3");
  });
  it("scroll-padding-bottom rechnet mit --bottomnav-h und --bottomnav-over, mit eigener Regel für Seiten mit fester Aktionsleiste", () => {
    const regeln = css.split(NL).filter((z) => z.includes("scroll-padding-bottom"));
    // genau drei: Grundregel, feste Aktionsleiste (PageHeader), feste Lobby-Leiste (LobbyAktionsleiste); jede rechnet mit der gemessenen Navigationshöhe
    expect(regeln.length).toBe(3);
    for (const z of regeln) expect(z, z).toContain("var(--bottomnav-h");
    expect(regeln[0]).toContain("var(--bottomnav-over");
    expect(regeln[1]).toContain("6.5rem"); // Selektor steht auf der Zeile davor: html:has([data-page-action] …) (unten geprüft)
    expect(regeln[2]).toContain("data-lobbyleiste");
    expect(regeln[2]).toContain("var(--bottomnav-h, calc(3.5rem + env(safe-area-inset-bottom))) + var(--bottomnav-over, 1rem) + 5rem"); // Rückfall = 9.5rem + Sicherheitsabstand wie vor 679
    // die Lobby-Leiste sitzt auf der gemessenen Navigation samt Überstand des Mittelknopfs (bei 86 px hoher Navigation nicht darunter, Knopf bleibt frei)
    expect(readFileSync("src/app/lobby/[id]/LobbyAktionsleiste.tsx", "utf8")).toContain("bottom-[calc(var(--bottomnav-h,calc(3.5rem+env(safe-area-inset-bottom)))+var(--bottomnav-over,1rem))]");
    expect(css).toContain("html:has([data-page-action]:not([style*=");
  });
  it("Footer und PageShell rechnen den Abstand am Seitenende aus den Variablen (kein festes pb-24 mehr)", () => {
    expect(fuss).toContain("fuss-abstand");
    expect(fuss).not.toContain("pb-24");
    const regel = css.slice(css.indexOf(".fuss-abstand {"));
    expect(regel.slice(0, regel.indexOf("}"))).toContain("var(--bottomnav-h");
    expect(css).toContain("body:has([data-page-action]:not([style*=");
    expect(huelle).toContain("var(--bottomnav-over");
    expect(huelle).not.toContain("pb-24");
  });
});

// Wechsel Normal <-> Turnier-Menü ohne Remount (BottomNav sitzt im Root-Layout, nurTurnier kann sich ändern): der Effekt darf den Mittelknopf nicht nur beim Mount lesen.
describe("Navigation: Wechsel zwischen normalem Menü und Turnier-Menü", () => {
  const effekt = nav.slice(nav.indexOf("useLayoutEffect(() => {"), nav.indexOf("const entry = "));
  it("der Effekt hängt von nurTurnier ab (läuft beim Wechsel neu, räumt auf und misst neu)", () => {
    expect(effekt).toContain("[nurTurnier]");
    expect(effekt).not.toContain("}, []);");
  });
  it("der Mittelknopf wird in setze() jedes Mal neu gesucht und nur gewertet, wenn er im Dokument hängt (isConnected)", () => {
    const setze = effekt.slice(effekt.indexOf("const setze = () => {"), effekt.indexOf("setze();"));
    expect(setze).toContain('querySelector("[data-nav-mitte]")');
    expect(setze).toContain("isConnected");
  });
  it("der Beobachter erfasst den Mittelknopf nach dem Wechsel neu (Effekt-Lauf je nurTurnier)", () => {
    expect(effekt).toContain("beobachter.disconnect()");
    expect(effekt).toContain("observe(mitte)");
  });
});
