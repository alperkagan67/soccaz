import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket 4: Weg des Neulings (Anmelden, Willkommen, Einladung) im Look hinter look_start_enabled. Quelltext-Prüfungen der Weichen und der Look-Dateien; das Browserverhalten prüft tests/e2e/look-neuling.spec.ts.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Weichen: Schalter AUS = bisheriger JSX unverändert, AN = Look", () => {
  it("Anmelden: Weiche vor dem bisherigen JSX; die Aktionen (signIn) bleiben in page.tsx, die Oberfläche kennt keine Auth-Logik", () => {
    const s = lesen("src/app/anmelden/page.tsx");
    expect(s).toMatch(/if \(await lookAn\(\)\) \{[\s\S]*<LookSeite>[\s\S]*<AnmeldenLook /);
    expect(s).toContain('await signIn("google", { redirectTo: next });'); // bisheriger JSX unverändert
    expect(s).toContain('await signIn("dev", {');
    expect(s.indexOf("lookAn()")).toBeLessThan(s.indexOf('<section className="mx-auto mt-8 max-w-sm space-y-4">'));
    const look = lesen("src/app/anmelden/AnmeldenLook.tsx");
    expect(look).not.toMatch(/signIn|"use server"|@\/auth/);
    for (const t of ["signin.title", "signin.google", "signin.apple", "signin.banned", "signin.appleEmail", "signin.appleKeineEmail", "signin.unavailable"]) expect(look, t).toContain(t);
  });
  it("beide Zweige in page.tsx rufen dieselben Anmelde-Aktionen auf (Anbieter, Ziel, Felder), damit sie nicht auseinanderlaufen", () => {
    const s = lesen("src/app/anmelden/page.tsx");
    const ende = s.indexOf("\n  return ("); // der bisherige Zweig beginnt mit zwei Leerzeichen Einrückung (der Look-Zweig hat vier)
    const look = s.slice(s.indexOf("if (await lookAn())"), ende);
    const alt = s.slice(ende);
    // Anbieter und Ziel: Look über eine Aktion mit Anbieter (google, apple), bisher je ein Aufruf; Ziel immer redirectTo: next
    expect(look).toContain("await signIn(anbieter, { redirectTo: next });");
    expect(look).toContain('anmelden.bind(null, "google")');
    expect(look).toContain('anmelden.bind(null, "apple")');
    expect(alt).toContain('await signIn("google", { redirectTo: next });');
    expect(alt).toContain('await signIn("apple", { redirectTo: next });');
    // der Dev-Login ist in beiden Zweigen wörtlich derselbe Aufruf
    const dev = (t: string) => /await signIn\("dev", \{[\s\S]*?\}\);/.exec(t)?.[0].replace(/\s+/g, "").replace(/,\}/g, "}"); // Leerraum und letztes Komma sind Formatierung, die Felder und das Ziel müssen gleich sein
    expect(dev(look)).toBeDefined();
    expect(dev(look)).toBe(dev(alt));
    expect(s).toContain("beide Zweige gleich halten");
  });
  it("Anmelden im Look: genau ein Hauptknopf (Google), Apple und Dev-Login leise, Sperre und Fehler als Meldung mit Rolle alert", () => {
    const look = lesen("src/app/anmelden/AnmeldenLook.tsx");
    expect(look.match(/lk-btn-haupt/g)).toHaveLength(2); // Google, sonst (ohne Google) der Dev-Login: nie beide orange
    expect(look).toMatch(/<form action=\{googleAktion\}>\s*<button className="lk-btn lk-btn-haupt lk-btn-gross lk-voll">/);
    expect(look).toContain('hatGoogle ? "lk-btn lk-btn-leise lk-btn-gross lk-voll" : "lk-btn lk-btn-haupt lk-btn-gross lk-voll"');
    expect(look).toContain('art="error"');
    expect(look).toContain("<KontoHinweis />");
    expect(look).toContain("<LookFuss kompakt />"); // nur Rechtliches und Sprache, keine Link-Wüste
  });
  it("Einladung: Weiche nach der Einrichtungs-Weiterleitung, bisheriger JSX und Wortlaut bleiben", () => {
    const s = lesen("src/app/einladung/[token]/page.tsx");
    expect(s.indexOf("redirect(`/willkommen?next=")).toBeLessThan(s.indexOf("if (await lookAn())"));
    expect(s).toContain("Anmelden und beitreten");
    expect(s).toContain('data-testid="invite-steps"');
  });
  it("Einladung im Look: alle vier Zustände, Wortlaut der Knöpfe bleibt, genau eine Hauptaktion je Zustand", () => {
    const look = lesen("src/app/einladung/[token]/EinladungLook.tsx");
    expect(look.match(/ueberschrift titel=/g)).toHaveLength(2); // ungültig und abgelaufen tragen die Seite: Titel als h1
    expect(lesen("src/components/look/LookBausteine.tsx")).toContain('const Titel = ueberschrift ? "h1" : "p";');
    for (const t of ["Link ungültig", "Link abgelaufen", "Anmelden und beitreten", 'data-testid="invite-steps"', 'data-testid="einladung-karte"']) expect(look, t).toContain(t);
    expect(look).toContain('<JoinForm token={token} knopfClassName="lk-btn lk-btn-haupt" fehlerClassName="lk-fehler" />');
    const join = lesen("src/app/einladung/[token]/JoinForm.tsx");
    expect(join).toContain("Team beitreten");
    expect(join).toContain('fehlerClassName = "error"'); // ohne Look dieselben Klassen wie bisher
    expect(join).toContain("<SubmitButton pending={pending} className={knopfClassName}>");
  });
  it("Willkommen: nur die Prop look wird durchgereicht (Fokus-Layout des Assistenten), Schritte, Felder und Datumsfelder bleiben unverändert", () => {
    const seite = lesen("src/app/willkommen/page.tsx");
    expect(seite).toMatch(/if \(await lookAn\(\)\) return <><LookMerker \/><PlayerOnboarding [^\n]* look klasse=\{`\$\{anzeige\.variable\} ak-willkommen`\} \/><\/>;/);
    expect(seite).toContain('defaultName={user.appleId !== null && user.name === APPLE_NAME_PLATZHALTER ? "" : user.name}'); // bisheriger Pfad unverändert
    const ob = lesen("src/app/willkommen/PlayerOnboarding.tsx");
    expect(ob).toContain("look = false");
    expect(ob).toContain("...(look ? { look: true, klasse } : {})");
    expect(ob).not.toContain("seite="); // keine Seitenfläche
    expect(ob).not.toContain("abbrechenHref"); // Willkommen lässt sich nicht abbrechen
    expect(ob).toContain("<DateParts"); // die Datumsfelder bleiben der bisherige Baustein
  });
});

describe("Stil: nur lk-Klassen, keine neue Bewegung", () => {
  it("die neuen Regeln beginnen mit .lk- und enthalten keine Animation", () => {
    const css = lesen("src/components/look/look.css");
    const teil = css.slice(css.indexOf("Weg des Neulings (Paket 4)"), css.indexOf("Paket 5a: Hülle")); // der Abschnitt von Paket 5a (Hülle um bestehende Seiten) beginnt mit .look und hat eigene Prüfungen in look-seiten.test.ts
    expect(teil).toContain(".lk-schmal {");
    expect(teil).not.toMatch(/animation|@keyframes|transition/);
    for (const zeile of teil.split("\n").filter((z) => /^\.[a-z]/.test(z))) expect(zeile.startsWith(".lk-"), zeile).toBe(true);
  });
});
