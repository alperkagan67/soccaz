import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGES, translator, type MessageKey } from "@/lib/i18n";
import { profilMeta } from "@/lib/profil-meta";
import { positionText } from "@/lib/position-anzeige";
import { TEAM_COLORS } from "@/lib/color";
import { festerText } from "./fester-text";

// Backlog 689b2 (Erstnutzer 689a/b1, Funde 1, 2, 3, 5): Herausforderungen auf /app (und /suche), Position im Untertitel und der Titel der Teamfarbe stehen in der gewählten Sprache; Deutsch bleibt wortgleich.
const DE_ALT: Record<string, string> = {
  "chal.label": "Herausforderungen",
  "chal.incoming": "Herausforderungen an euch ({n})",
  "chal.outgoing": "Eure Herausforderungen ({n})",
  "chal.mid": " fordert ",
  "chal.end": " heraus",
  "chal.replyBy": "Antwort bis {when} Uhr",
  "chal.meta": "{when} Uhr · {min} Min · {city}",
  "chal.metaShort": "{when} Uhr · {min} Min",
  "chal.waiting": "wartet auf Antwort",
  "chal.view": "Ansehen und annehmen",
  "chal.open": "Öffnen",
  "chal.privacy": "Herausforderungen sind privat: Nur das herausgeforderte Team sieht sie (in „Mein Bereich“, in der Glocke und über den Link). Wollt ihr, dass alle Teams eure Suche sehen, legt eine normale öffentliche Suche an.",
  "position.Torwart": "Torwart",
  "position.Abwehr": "Abwehr",
  "position.Mittelfeld": "Mittelfeld",
  "position.Angriff": "Sturm",
  "position.Flexibel": "Flexibel",
  "color.red": "Rot",
  "color.burgundy": "Bordeaux",
  "color.pink": "Pink",
  "color.violet": "Violett",
  "color.navy": "Marine",
  "color.blue": "Blau",
  "color.skyblue": "Himmelblau",
  "color.teal": "Türkis",
  "color.green": "Grün",
  "color.yellow": "Gelb",
  "color.white": "Weiß",
  "color.black": "Schwarz"
};
// Text in beiden Sprachen gleich (Name der Farbe) oder bewusst leer (Englisch braucht kein Schlusswort)
const GLEICH_ERLAUBT = new Set(["color.pink"]);
const LEER_ERLAUBT = new Set(["chal.end"]);
const lies = (p: string) => readFileSync(p, "utf8");
const de = translator("de");
const en = translator("en");

describe("Schlüssel chal.*, position.*, color.*", () => {
  it("Deutsch ist wortgleich zu vorher, Englisch ist da, ohne Umlaut, mit denselben Platzhaltern und nicht mehr der deutsche Text", () => {
    const vars = (s: string) => s.split("{").slice(1).map((x) => x.split("}")[0]).sort();
    for (const [k, alt] of Object.entries(DE_ALT)) {
      const d = MESSAGES.de[k as MessageKey];
      const e = MESSAGES.en[k as MessageKey];
      expect(d, k).toBe(alt);
      if (!LEER_ERLAUBT.has(k)) expect(e?.trim().length, k).toBeGreaterThan(0);
      expect(e, k).not.toMatch(/[äöüß]/);
      if (!GLEICH_ERLAUBT.has(k) && !LEER_ERLAUBT.has(k)) expect(e, k + ": Englisch ist noch der deutsche Text").not.toBe(d);
      expect(vars(e), k).toEqual(vars(d));
    }
  });
  it("jede Teamfarbe und jede Position hat einen Schlüssel", () => {
    for (const c of TEAM_COLORS) expect(MESSAGES.de[("color." + c.key) as MessageKey], c.key).toBe(c.name);
    for (const p of ["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"]) expect(MESSAGES.en[("position." + p) as MessageKey], p).toBeTruthy();
  });
});

describe("Position im Untertitel von /app", () => {
  it("Deutsch wie bisher (auch ohne t), Englisch übersetzt, nie das Wort null", () => {
    expect(profilMeta("Mittelfeld", "Essen")).toBe("Mittelfeld · Essen");
    expect(profilMeta("Mittelfeld", "Essen", de)).toBe("Mittelfeld · Essen");
    expect(profilMeta("Mittelfeld", "Essen", en)).toBe("Midfield · Essen");
    expect(profilMeta("Angriff", null, en)).toBe("Attack");
    expect(profilMeta(null, null, en)).toBeUndefined();
    expect(positionText("Angriff", de)).toBe("Sturm");
    expect(positionText("Unbekannt", en)).toBe("Unbekannt");
  });
});

describe("kein fester deutscher Text mehr (Parser) und t kommt an jeder Aufrufstelle an", () => {
  for (const datei of ["src/components/Challenges.tsx", "src/components/TeamColor.tsx", "src/lib/profil-meta.ts"]) it(datei, () => expect(festerText(lies(datei))).toEqual([]));
  it("profilMeta bekommt auf /app t als drittes Argument, die Turnier-Variante nutzt positionText", () => {
    for (const d of ["src/app/app/page.tsx", "src/app/app/MeineSpieleLook.tsx"]) expect(lies(d), d).toContain("profilMeta(user.position, user.city, t)");
    for (const d of ["src/app/app/TurnierDashboard.tsx", "src/app/app/TurnierDashboardLook.tsx"]) {
      expect(lies(d), d).toContain("positionText(user.position, tr)");
      expect(lies(d), d).not.toContain("positionAnzeige(user.position)");
    }
  });
  it("Challenges rechnet Zeiten mit der Sprache der Seite und ist eine Server-Komponente mit getT", () => {
    const q = lies("src/components/Challenges.tsx");
    expect(q).toContain("await getT()");
    expect(q).toContain("formatDateTime(c.startsAt, locale)");
    expect(q).not.toContain("formatDateTime(c.startsAt)");
  });
  it("die Team-Links im Abschnitt sind mindestens 44 px hoch (Erstnutzer: 21 px)", () => {
    const q = lies("src/components/Challenges.tsx");
    const links = q.split("<Link ").slice(1).map((x) => x.slice(0, x.indexOf(">")));
    const team = links.filter((l) => l.includes("/teams/"));
    expect(team).toHaveLength(2);
    for (const l of team) expect(l, l).toContain("min-h-11");
  });
  it("die Teamfarbe nennt ihren Namen in der Sprache der Seite", () => {
    const q = lies("src/components/TeamColor.tsx");
    expect(q).toContain("await getT()");
    expect(q).not.toContain("title={c.name}");
  });
});
