import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// Paket 2: Startseite im Look hinter look_start_enabled. AUS = bisheriger Baum, AN = StartLook; Test-IDs, Wortlaut und eine Hauptaktion bleiben.
const zustand = vi.hoisted(() => ({ an: false, user: null as null | { id: string; onboardedAt: Date | null }, nurTurnier: false }));

vi.mock("@/server/look-schalter", () => ({ lookAn: async () => zustand.an }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ locale: "de", t: (k: string) => k }) }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => zustand.user }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
vi.mock("@/server/sponsors", () => ({ activeSponsors: async () => [] }));
vi.mock("@/lib/turnier-only", () => ({ gesperrtFuerNutzer: () => zustand.nurTurnier }));
vi.mock("@/components/BoardSection", () => ({ BoardSection: function BoardSection() { return null; } }));
vi.mock("@/components/MyGames", () => ({ MyGames: function MyGames() { return null; } }));
vi.mock("@/components/GameModes", () => ({ GameModes: function GameModes() { return null; } }));
vi.mock("@/components/HowItWorks", () => ({ HowItWorks: function HowItWorks() { return null; } }));
vi.mock("@/components/look/LookSeite", () => ({ LookSeite: function LookSeite({ children }: { children: ReactNode }) { return children; } }));
vi.mock("@/app/StartLook", () => ({ StartLook: function StartLook() { return null; } }));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));

import Home from "@/app/page";

const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

function namen(knoten: ReactNode, aus: string[] = []): string[] {
  if (!knoten || typeof knoten !== "object") return aus;
  if (Array.isArray(knoten)) {
    knoten.forEach((k) => namen(k, aus));
    return aus;
  }
  const el = knoten as { type?: unknown; props?: { children?: ReactNode } };
  if (typeof el.type === "function") aus.push((el.type as { name: string }).name);
  namen(el.props?.children, aus);
  return aus;
}

describe("Startseite: Schalter look_start_enabled", () => {
  beforeEach(() => {
    zustand.an = false;
    zustand.user = null;
    zustand.nurTurnier = false;
  });
  it("AUS (Standard): der bisherige Baum mit GameModes, HowItWorks und den offenen Spielen (OpenRequests), kein StartLook", async () => {
    const gefunden = namen(await Home());
    expect(gefunden).toEqual(expect.arrayContaining(["GameModes", "HowItWorks", "OpenRequests"]));
    expect(gefunden).not.toContain("StartLook");
    expect(gefunden).not.toContain("LookSeite");
  });
  it("AN: StartLook in der Look-Hülle, nicht der bisherige Baum", async () => {
    zustand.an = true;
    const gefunden = namen(await Home());
    expect(gefunden).toEqual(["LookSeite", "StartLook"]);
  });
  it("AN gilt auch für Angemeldete und im Turnier-Betrieb", async () => {
    zustand.an = true;
    zustand.user = { id: "u1", onboardedAt: new Date() };
    expect(namen(await Home())).toContain("StartLook");
    zustand.nurTurnier = true;
    expect(namen(await Home())).toContain("StartLook");
  });
  it("die Weiche ist klein: der bisherige JSX steht unverändert in page.tsx (Quelltext-Wächter bleiben gültig)", () => {
    const s = lesen("src/app/page.tsx");
    expect(s).toContain('btn btn-primary" data-testid="home-main-action"');
    expect(s).toContain("<GameModes signedIn={Boolean(user)} quiet aus={aus} nurTurnier={nurTurnier} t={t} />");
    expect(s).toMatch(/if \(await lookAn\(\)\) return <LookSeite>/);
  });
});

describe("Startseite im Look: Test-IDs, Wortlaut, eine Hauptaktion, kein Foto", () => {
  const dateien = ["src/app/StartLook.tsx", "src/components/look/LookHero.tsx", "src/components/look/LookSpielarten.tsx", "src/components/look/LookSchritte.tsx"];
  const alles = dateien.map(lesen).join("\n");
  it("Test-IDs der bisherigen Seite bleiben", () => {
    for (const id of ["home-main-action", "game-modes", "mode-team", "mode-private", "mode-tournament", "how-it-works", "platform-stats", "home-no-requests"]) expect(alles, id).toMatch(new RegExp(`(data-testid|testId)="${id}"`));
    expect(lesen("src/app/StartLook.tsx")).toContain("<MyGames userId={user.id} />"); // my-games, my-game
  });
  it("Linktexte der Spielarten bleiben", () => {
    for (const t of ["einstiegText", "modes.private.create", "modes.turnier.view", "modes.turnier.host"]) expect(alles, t).toContain(t); // Backlog 684: Texte über Schlüssel
    expect(lesen("src/lib/suche-einstieg.ts"), "der bisherige Linktext steht im Helfer (Schalter AUS)").toContain("Spiel anbieten");
    expect(lesen("src/components/look/LookSpielarten.tsx"), "„Offene Spiele ansehen“ steht schon im Kopf, nicht doppelt in der Karte").not.toContain("Offene Spiele ansehen");
    for (const k of ["home.start", "home.continue", "home.toTournaments", "home.viewRequests"]) expect(alles, k).toContain(k); // „Team gründen“ steht auf Meine Spiele und in den Schritten, im Kopf nur EIN Textlink
  });
  it("genau eine Hauptaktion (lk-btn-haupt) und sie hat die Test-ID home-main-action", () => {
    expect(alles.match(/lk-btn-haupt/g)).toHaveLength(2); // Kopf (Gast) und kompakter Kopf (angemeldet): je Ansicht wird genau EIN Kopf gezeigt, also genau eine Hauptaktion
    expect(lesen("src/components/look/LookHero.tsx")).toMatch(/lk-btn lk-btn-haupt" data-testid="home-main-action"/);
  });
  it("Zweige Gast, angemeldet, Turnier-Betrieb und Zahlungen AUS sind wie bisher", () => {
    const hero = lesen("src/components/look/LookHero.tsx");
    expect(hero).toContain('nurTurnier ? "/turniere" : signedIn ? "/app" : "/anmelden"');
    expect(lesen("src/components/look/LookSchritte.tsx")).toMatch(/zahlungenAus\(\)/);
    expect(lesen("src/app/StartLook.tsx")).toContain("!nurTurnier && <MyGames") ;
  });
  it("kein Hero-Foto und keine Logo-Kachel im Kopf (das Logo steht in der Kopfzeile der App), keine Bilddatei des Reels, keine fremde Adresse", () => {
    expect(alles).not.toMatch(/socca-reel|\.mp4|<video|\.jpg/);
    expect(alles).not.toMatch(/https?:\/\//);
    expect([...alles.matchAll(/<Image[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual([]);
  });
  it("Meine Turniere: höchstens zwei, nur laufende oder kommende, nur Anzeige", () => {
    const s = lesen("src/app/StartLook.tsx");
    expect(s).toContain("myTournamentsAsPlayerOrOrganizer");
    expect(s).toContain('x.status !== "finished" && x.status !== "cancelled"');
    expect(s).toContain(".slice(0, 2)");
  });
});

describe("Startseite im Look: Überarbeitung nach der Abnahme", () => {
  it("Zähler unter der Schwelle werden nicht gezeigt, die Leiste erst ab zwei Zählern, am Ende statt zwischen Überschrift und Schritten", () => {
    const s = lesen("src/components/look/LookSchritte.tsx");
    expect(s).toContain("export const ZAHL_SCHWELLE = 10;");
    expect(s).toContain(".filter(([n]) => n >= ZAHL_SCHWELLE)");
    expect(s).toContain("zahlen.length >= 2");
    expect(s.indexOf('data-testid="platform-stats"')).toBeGreaterThan(s.indexOf("<ol "));
  });
  it("K.-o.-System bricht nicht mitten im Wort", async () => {
    const { ohneUmbruch } = await import("@/components/look/text");
    expect(ohneUmbruch("Mehrere Teams, K.-o.-System, ein Sieger.")).toBe("Mehrere Teams, K.-\u2060o.-\u2060System, ein Sieger.");
    expect(ohneUmbruch("ohne Treffer")).toBe("ohne Treffer");
  });
  it("Ladezustand im Look (Karten, Suspense) und Leerzustand der offenen Spiele als Karte mit Knopf", () => {
    const s = lesen("src/app/StartLook.tsx");
    expect(s).toContain("<Suspense fallback={<Laden");
    expect(s).toContain('data-testid="home-no-requests"');
    expect(s).toMatch(/eintraege\.length === 0/);
  });
  it("Spielarten als Sammelkarten: Eselsohr und orange Rand bei Hover und Fokus", () => {
    const css = lesen("src/components/look/look.css");
    expect(css).toMatch(/\.lk-spielart::after/);
    expect(css).toMatch(/\.lk-spielart:focus-within/);
  });
  it("Kopf ab 900 px zweispaltig mit dem Spielfeld aus CSS (aria-hidden, nur Schmuck)", () => {
    expect(lesen("src/components/look/look.css")).toMatch(/@media \(min-width: 900px\) \{\s*\.lk-hero \{ display: grid;/);
    expect(lesen("src/components/look/LookHero.tsx")).toContain('className="lk-spielfeld" aria-hidden');
  });
});

describe("Startseite im Look: Rest der Abnahme", () => {
  // Hinweiszeile und Text im Kopf liegen auf dem Rasenverlauf: heller Punkt = hellster Verlaufston (#1f4130) mit dem Mähstreifen (5 % Weiß)
  const lum = (hex: string) => {
    const k = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
  };
  const kontrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  it("Kontrast im Kopf mit den echten Werten (Basis #1c3a2b nach #13281d, Mähstreifen 3,5 % Weiß, Flutlicht 22 %): Fließtext ab 4,5:1, große Zeile ab 3:1", () => {
    const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    const hexAus = (c: number[]) => "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
    const mix = (a: [number, number, number], b: [number, number, number], anteilB: number) => a.map((x, i) => x * (1 - anteilB) + b[i] * anteilB) as [number, number, number];
    const weiss: [number, number, number] = [255, 255, 255];
    const css = lesen("src/components/look/look.css");
    // die Werte stammen aus dem Stil; hier nur die Quelle prüfen
    expect(css).toContain("#1c3a2b 0%, #13281d 60%");
    expect(css).toContain("rgba(255, 244, 214, 0.22)");
    expect(css).toContain("rgba(255, 255, 255, 0.035)");
    const basis = rgb("#1c3a2b");
    // Fließtext und Hinweiszeile liegen unterhalb des Flutlichts (das Flutlicht reicht nur bis etwa ein Drittel der Höhe): Verlauf bei 40 % der Höhe plus Mähstreifen
    const textgrund = hexAus(mix(mix(basis, rgb("#13281d"), 40 / 60), weiss, 0.035));
    expect(kontrast("#a3b5ab", textgrund), "gedämpfte Schrift auf dem Textgrund").toBeGreaterThanOrEqual(4.5);
    expect(kontrast("#eef4f0", textgrund), "Tinte auf dem Textgrund").toBeGreaterThanOrEqual(7);
    // die große Zeile steht im Flutlicht: Basis mit 22 % Flutlicht und Mähstreifen (große Schrift: 3:1)
    const flutlicht = hexAus(mix(mix(basis, rgb("#fff4d6"), 0.22), weiss, 0.035));
    expect(kontrast("#eef4f0", flutlicht), "Tinte der Zeile im Flutlicht").toBeGreaterThanOrEqual(3);
    expect(css).toContain(".lk-hero-titel span { color: #ffa070; }");
    expect(kontrast("#ffa070", flutlicht), "Orange-Text der Zeile im Flutlicht").toBeGreaterThanOrEqual(3);
  });
  it("Sammelkarten mit Wasserzeichen (2, VS, 8), Kopf mit Textlink statt drittem Knopf (angemeldet), Zeitleiste mit Großziffern", () => {
    const sp = lesen("src/components/look/LookSpielarten.tsx");
    for (const z of ['zeichen="2"', 'zeichen="VS"', 'zeichen="8"']) expect(sp).toContain(z);
    // Hauptknopf und Textlink stehen in EINER Zeile (nebeneinander)
    const heroTsx = lesen("src/components/look/LookHero.tsx");
    expect(heroTsx.indexOf('className="lk-reihe"')).toBeLessThan(heroTsx.indexOf('className="lk-textlink"'));
    expect(heroTsx.indexOf('className="lk-textlink"')).toBeLessThan(heroTsx.indexOf("</div>", heroTsx.indexOf('className="lk-reihe"')));
    const sch = lesen("src/components/look/LookSchritte.tsx");
    expect(sch).toContain("lk-zeitleiste");
    expect(sch).toContain("lk-ziffer");
    expect(sch).not.toContain("lk-zahl\"");
  });
});

describe("Startseite im Look: Turnierbaum-Teaser", () => {
  const baum = lesen("src/components/look/LookTurnierbaum.tsx");
  it("gezeichnet aus Formen: aria-hidden, keine Namen, keine Zahlen, kein Foto; der Text sagt dasselbe in Worten", () => {
    expect(baum).toContain('role="presentation" aria-hidden');
    expect(baum).not.toMatch(/<text\b|<image\b|<Image\b|\.jpg|\.png/);
    expect(baum).toContain("Nach jedem Ergebnis rückt der Sieger eine Runde weiter, bis der Turniersieger feststeht.");
  });
  it("steht zwischen Spielarten und Schritten und gehört zur Startseite im Look (auch im Turnier-Betrieb)", () => {
    const s = lesen("src/app/StartLook.tsx");
    expect(s.indexOf("<LookSpielarten")).toBeLessThan(s.indexOf("<LookTurnierbaum"));
    expect(s.indexOf("<LookTurnierbaum")).toBeLessThan(s.indexOf("<LookSchritte"));
    expect(s).not.toMatch(/nurTurnier[^\n]*<LookTurnierbaum/);
  });
});

describe("Startseite im Look: Nachbesserung nach Prüfer v3", () => {
  const css = lesen("src/components/look/look.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const hoehe = (sel: string): number => {
    const i = css.indexOf(`${sel} {`);
    const b = i < 0 ? "" : css.slice(i, css.indexOf("}", i));
    const v = /min-height:\s*([\d.]+)rem/.exec(b)?.[1];
    return v ? Number(v) * 16 : 0;
  };
  it("Tippflächen: Knöpfe, kleine Knöpfe und Textlinks mindestens 44 px (2,75 rem)", () => {
    for (const s of [".lk-btn", ".lk-btn-klein", ".lk-textlink", ".lk-weg-schritt"]) expect(hoehe(s), s).toBeGreaterThanOrEqual(44);
  });
  it("Turnierbaum am Handy als Weg zum Pokal, am Desktop als Baum; Zeile mit Zahlen und Link in der Textzeile", () => {
    const baum = lesen("src/components/look/LookTurnierbaum.tsx");
    expect(baum).toContain("lk-weg");
    expect(baum).toContain("8 Teams, 3 Runden, 7 Spiele.");
    expect(baum).not.toContain("lk-btn");
    expect(baum).toContain('<Wischbereich className="lk-baum-scroll" label="Turnierbaum, seitlich wischen">'); // am Handy ein wischbarer Ausschnitt, per Tastatur erreichbar
    expect(lesen("src/components/look/Wischbereich.tsx")).toContain("tabIndex: 0"); // nur bei echtem Überlauf ein Tab-Stopp
    expect(css).toMatch(/@media \(max-width: 639px\) \{ \.lk-baum-breit \{ min-width: 34rem;/);
  });
  it("Spielarten: Marke mit Wort neben dem Symbol, Turnier breiter, Privatspiel versetzt; kein erfundener Zahlenwert (nur die Teamzahlen des Assistenten 4 bis 16)", () => {
    const sp = lesen("src/components/look/LookSpielarten.tsx");
    for (const m of ['marke={t("modes.team.mark")}', 'marke={t("modes.private.mark")}', 'marke={t("modes.all.mark")}', "lk-spielart-breit"]) expect(sp, m).toContain(m);
    expect(sp).not.toContain("lk-spielart-versetzt"); // kein Versatz ohne Grund: gemeinsamer Boden
    expect(css).toMatch(/\.lk-raster-3 \{ grid-template-columns: repeat\(3, 1fr\); \}/); // bei 1440 gleich breite Karten
    expect(css).toMatch(/\.lk-spielart \.lk-reihe \{ margin-top: auto;/); // Wege unten bündig, Karten gleich hoch
    // keine Zahl und kein Bogen hinter dem Fließtext: die große Zahl steht im Kopfbereich der Karte, der Mittelkreis-Bogen der Zeitleiste ist entfallen
    expect(css).not.toMatch(/\.lk-wasserzeichen|\.lk-zeitleiste::after/);
    expect(sp).toContain("lk-gross");
    expect(sp).not.toContain("lk-wasserzeichen");
  });
  it("Abschnittsüberschriften groß in der Anzeigeschrift mit orangem Strich; Textlinks mit sichtbarer Fläche (Pille) von mindestens 44 px", () => {
    expect(css).toMatch(/\.lk-abschnitt \{ font-family: var\(--font-anzeige\)[^}]*font-size: clamp\(1\.875rem/);
    expect(css).toMatch(/\.lk-abschnitt::after \{[^}]*background: var\(--accent\)/);
    expect(css).toMatch(/\.lk-textlink \{ min-height: 2\.75rem; padding: 0 1rem; border: 1px solid/);
  });
  it("Hauptknopf plus Textlinks als EIN Muster für Gast und angemeldet; Spielfeld ragt über die Kartenkante", () => {
    const hero = lesen("src/components/look/LookHero.tsx");
    expect(hero).not.toMatch(/lk-btn-leise/);
    expect(hero.match(/lk-textlink"/g)?.length).toBe(2); // je Kopf (Gast, angemeldet) genau ein Textlink (Offene Spiele ansehen)
    expect(css).toMatch(/\.lk-spielfeld \{ display: block; position: absolute; right: 1\.75rem;/); // liegt ganz in der Karte, Strafraum und Tor werden nicht abgeschnitten
  });
});

describe("Startseite im Look: Politur v7", () => {
  const css = lesen("src/components/look/look.css");
  it("Fußzeile in Gruppen mit denselben Links wie die bisherige Fußzeile; die bisherige wird nur ausgeblendet, wenn die Gruppen dastehen", () => {
    const alt = lesen("src/components/Footer.tsx");
    const neu = lesen("src/components/look/LookFuss.tsx");
    const hrefsAlt = [...alt.matchAll(/show\("(\/[a-z]+)"\)/g)].map((m) => m[1]);
    expect(hrefsAlt.length).toBeGreaterThan(10);
    for (const h of hrefsAlt) expect(neu, h).toContain(`"${h}"`);
    expect(neu).toContain("hallenHref"); // Für Hallenbetreiber wie bisher
    expect(neu).toContain("pfadGesperrt"); // Turnier-Betrieb: gesperrte Bereiche entfallen wie bisher
    for (const g of ["footer.discover", "footer.help", "footer.legal"]) expect(neu, g).toContain(g); // Backlog 684: Überschriften über Schlüssel (Deutsch wortgleich)
    expect(neu, "Fußzeile ohne Umschalter: die Sprache wählt man nur auf /hilfe").not.toContain("LanguageSwitch");
    expect(css).toContain('body:has([data-look]:not([data-look-ende]):not([style*="display: none"]) [data-look-fuss]:not([style*="display: none"]):not([style*="display: none"] *)) > footer { display: none; }');
    expect(lesen("src/app/StartLook.tsx")).toContain("<LookFuss />");
    expect(lesen("src/components/Footer.tsx")).not.toMatch(/look/i); // gemeinsame Datei unverändert
  });
  it("Fußzeilen-Kontrast: Links in Tinte, Überschrift in Orange-Text, Sprache gedämpft und gewählte Sprache fett in Tinte (Farben aus den gemessenen Tokens)", () => {
    expect(css).toMatch(/\.lk-fuss-link \{[^}]*color: var\(--ink\)/);
    expect(css).toMatch(/\.lk-fuss-titel \{[^}]*color: var\(--accent-text\)/);
    expect(css).toContain('.lk-fuss-sprache button[aria-pressed="true"] { color: var(--ink)');
  });
  it("Kopf mit Wucht (4,5 rem am Desktop), Anstoß-Strich; Schritte am Desktop waagerecht; Baum als breites Band; Leerzustand mit großer Null und Knopf in voller Größe", () => {
    expect(css).toContain(".lk-hero-titel { font-size: 4.5rem; }");
    expect(lesen("src/components/look/LookHero.tsx")).toContain("lk-hero-strich");
    expect(css).toContain(".lk-zeitleiste { grid-template-columns: repeat(4, minmax(0, 1fr));");
    expect(css).toContain(".lk-turnierbaum { margin-inline: -3rem;");
    const s = lesen("src/app/StartLook.tsx");
    expect(s).toContain('className="lk-leer-zahl lk-anzeige"');
    expect(s).toContain('lk-btn lk-btn-leise">{einstieg.label}'); // Text aus dem Helfer (Schalter AUS: Spiel anbieten)
    expect(s).not.toContain("lk-leer space-y-3");
  });
});

describe("Startseite im Look: alle Bedienflächen mindestens 44 px", () => {
  const css = lesen("src/components/look/look.css").replace(/\/\*[\s\S]*?\*\//g, "");
  it(".lk-link (Mehr dazu in der Gebühr) hat wie Knöpfe und Textlinks mindestens 2,75 rem Höhe", () => {
    const i = css.indexOf(".lk-link {");
    const b = css.slice(i, css.indexOf("}", i));
    expect(b).toContain("display: inline-flex");
    expect(b).toMatch(/min-height:\s*2\.75rem/);
    expect(b).toMatch(/min-width:\s*2\.75rem/);
  });
  it("der e2e misst die Links auch in Karten (.lk-link) und im angemeldeten Zustand", () => {
    const e2e = lesen("tests/e2e/look-start.spec.ts");
    expect(e2e).toContain("main .lk-link");
    expect(e2e.match(/await zuKlein\(page\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Startseite im Look: Politur v8", () => {
  const css = lesen("src/components/look/look.css");
  it("EINE Seitenbreite für alle Abschnitte (bis 70 rem), die Kopfzeile der App passt sich nur auf Look-Seiten an, das Band ist erst ab 1280 px breiter", () => {
    expect(css).toContain(".lk-breit { width: min(70rem, calc(100vw - 2rem));");
    expect(css).toContain('header > div { max-width: min(70rem, calc(100vw - 2rem)); }');
    expect(css).toContain("@media (min-width: 1280px) { .lk-turnierbaum { margin-inline: -3rem; } }");
    expect(lesen("src/app/StartLook.tsx")).toContain('className="lk-breit space-y-8"');
  });
  it("Kopf (Gast): größere Zeile, Spielfeld über den Rand mit Glühen am Anstoßpunkt; angemeldet: kompakte Kopfzeile mit dem Knopf, ohne Werbeblock und ohne Einladungs-Hinweis", () => {
    expect(css).toContain(".lk-hero-titel { font-size: 5rem; }");
    expect(css).toContain(".lk-spielfeld { width: 27rem; right: -2.5rem; }");
    expect(css).toMatch(/\.lk-ball \{[^}]*box-shadow: 0 0 40px 14px/);
    const hero = lesen("src/components/look/LookHero.tsx");
    const kompakt = hero.slice(hero.indexOf("if (signedIn)"), hero.indexOf("return (", hero.indexOf("if (signedIn)") + 400) );
    expect(kompakt).toContain("lk-hero-kompakt");
    expect(kompakt).not.toContain("start-einladung");
    expect(kompakt).not.toContain("<Spielfeld");
    expect(css).toMatch(/\.lk-hero-kompakt \{ min-height: 0;/);
  });
  it("Schritte mit gleicher Titelhöhe am Desktop; Fußzeile ausgeglichen (Entdecken zweispaltig, vier Gruppen nebeneinander)", () => {
    expect(css).toMatch(/\.lk-etappe \.lk-titel \{ min-height: 3\.5rem;/);
    expect(css).toContain(".lk-fuss-gruppe:first-child .lk-liste { columns: 2;");
    expect(css).toContain(".lk-fuss-gruppen { grid-template-columns: 2fr 1fr 1fr; }");
    expect(css).toMatch(/@media \(max-width: 639px\) \{ \.lk-fuss \{ padding-bottom: calc\(6rem \+ env\(safe-area-inset-bottom\)\); \} \}/); // nie hinter der unteren Navigation
  });
});
