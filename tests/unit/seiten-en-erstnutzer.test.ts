import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n";
import { stadtLabel } from "@/lib/stadt-text";
import { formatDateTime } from "@/lib/time";
import { TimeField } from "@/components/ui/TimeField";
import { DateField } from "@/components/ui/DateField";
import { CITIES } from "@/lib/validation";

// Erstnutzer-Test EN (Look AUS/AN, 360/390 px): Funde 1 bis 7.
const lies = (f: string) => readFileSync(f, "utf8");

describe("(1) Pflichtmarke in der Sprache", () => {
  it("TimeField/DateField: EN 'Required', DE 'Pflichtfeld' (Standard)", () => {
    const zeit = (locale?: "de" | "en") => renderToStaticMarkup(createElement(TimeField, { name: "from1", label: "From", required: true, ohneHinweis: true, ...(locale ? { locale } : {}) }));
    expect(zeit("en")).toContain("Required");
    expect(zeit("en")).not.toContain("Pflichtfeld");
    expect(zeit()).toContain("Pflichtfeld");
    const tag = renderToStaticMarkup(createElement(DateField, { name: "day1", label: "Time window", required: true, ohneHinweis: true, locale: "en" }));
    expect(tag).toContain("Required");
    expect(tag).not.toContain("Pflichtfeld");
  });
  it("QueueForm reicht die Sprache an alle drei Felder", () => {
    const q = lies("src/app/matchmaking/QueueForm.tsx");
    expect(q.match(/locale=\{locale\}/g)?.length).toBe(3);
  });
});

describe("(2) Stadtliste: 'Andere (NRW)' ist übersetzt, der Wert bleibt", () => {
  it("EN 'Other (NRW)', DE unverändert, andere Städte unverändert", () => {
    expect(stadtLabel(translator("en"), "Andere (NRW)")).toBe("Other (NRW)");
    expect(stadtLabel(translator("de"), "Andere (NRW)")).toBe("Andere (NRW)");
    expect(stadtLabel(translator("en"), "Essen")).toBe("Essen");
    expect(CITIES).toContain("Andere (NRW)");
  });
  it("beide Seiten und die Suchliste benutzen stadtLabel; der Wert (value) bleibt der deutsche Eintrag", () => {
    for (const f of ["src/app/matchmaking/page.tsx", "src/app/turniere/page.tsx", "src/app/matchmaking/QueueForm.tsx"]) expect(lies(f)).toMatch(/<option key=\{c\} value=\{c\}>\{stadtLabel\(/);
    expect(lies("src/components/OpenSearches.tsx")).toContain("city: stadtLabel(t, s.city)");
    // alle Anzeigestellen: Turnierliste, Warteliste, „Meine Suche seit“
    expect(lies("src/app/turniere/page.tsx")).toContain("{stadtLabel(tr, t.city)} · {t.startsOn}");
    const mm = lies("src/app/matchmaking/page.tsx");
    expect(mm).toContain("`${stadtLabel(t, w.city)} ${w.n}");
    expect(mm).toContain("city: stadtLabel(t, m.city), min: m.durationMin");
    // keine Anzeige mit der rohen Stadt: kein `${w.city}`, kein `city: m.city`, kein `{t.city}`
    expect(mm).not.toMatch(/${w.city}|city: m.city/);
    expect(lies("src/app/turniere/page.tsx")).not.toContain("{t.city} ·");
  });
});

describe("(3) und (5) Filter: Text nicht abgeschnitten, Tippflächen 44 px", () => {
  it("keine 36-px-Steuerelemente mehr auf /matchmaking; Filterzeile bricht um statt abzuschneiden", () => {
    const p = lies("src/app/matchmaking/page.tsx");
    expect(p).not.toContain("!min-h-9");
    expect(p).not.toContain("!py-1");
    expect(p).toMatch(/<form className="flex min-w-0 max-w-full flex-wrap gap-2" role="search"/);
    expect(p).toContain("min-w-[9rem]");
    expect(p).toContain("whitespace-nowrap");
    expect(lies("src/app/turniere/page.tsx")).toContain("flex flex-wrap gap-2");
  });
  it("'+ weiteres Zeitfenster' hat 44 px Höhe", () => {
    expect(lies("src/app/matchmaking/QueueForm.tsx")).toContain("inline-flex min-h-11 items-center text-sm text-accent-fg underline");
  });
});

describe("(4) Datum und Uhrzeit EN mit Monatsname", () => {
  const d = new Date("2026-12-11T17:00:00Z");
  it("EN: 'Fri 11 Dec, 18:00' (kein 11/12), Berliner Zeit", () => {
    expect(formatDateTime(d, "en")).toBe("Fri 11 Dec, 18:00");
    expect(formatDateTime(new Date("2026-12-06T04:42:00Z"), "en")).toBe("Sun 6 Dec, 05:42");
    expect(formatDateTime(d, "en")).not.toMatch(/\d\/\d/);
  });
  it("DE unverändert", () => {
    expect(formatDateTime(d)).toBe(d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));
    expect(formatDateTime(d)).toMatch(/18:00/);
  });
});

describe("(6) Datum eigene Zeile", () => {
  it("Datum über beide Spalten, Von/Bis darunter (kein Dreierraster mehr)", () => {
    const q = lies("src/app/matchmaking/QueueForm.tsx");
    expect(q).not.toContain("grid grid-cols-3 gap-2");
    expect(q).toMatch(/<div className="col-span-2">\s*<DateField/);
  });
});

describe("(7) Teamname in der Suchliste ist eigenständig: 44 px Trefferfläche", () => {
  it("Link hat min-h-11", () => {
    expect(lies("src/components/OpenSearches.tsx")).toMatch(/href=\{`\/teams\/\$\{s\.teamSlug\}`\} className="inline-flex min-h-11 items-center /);
  });
});
