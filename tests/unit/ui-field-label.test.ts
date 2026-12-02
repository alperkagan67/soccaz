import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Field } from "@/components/ui/Field";

// Erstnutzer-Fund: "PositionPflichtfeld" klebte am Label. Label-Text und Pflichtwort brauchen im Textinhalt ein Leerzeichen dazwischen (Screenreader, Snapshots).
const html = (required: boolean) => renderToStaticMarkup(createElement(Field as never, { name: "position", label: "Position", required } as never, createElement("input", { type: "text" })));
// Textteile des Labels ohne Entfernen von Tags (kein Regex-Tag-Strip): alle Texte zwischen ">" und "<" im Label, in Reihenfolge, zusammengesetzt
const labelText = (m: string) => {
  const label = /<label[^>]*>([\s\S]*?)<\/label>/.exec(m)?.[1] ?? "";
  return [...label.matchAll(/>([^<]+)</g)].map((x) => x[1]).join("");
};

describe("Field: Label mit Pflichtwort", () => {
  it("Pflichtfeld: der Textinhalt des Labels ist 'Position Pflichtfeld' (mit Leerzeichen)", () => {
    expect(labelText(html(true))).toBe("Position Pflichtfeld");
  });
  it("kein Pflichtfeld: der Label-Text bleibt 'Position' ohne angehängtes Leerzeichen", () => {
    expect(labelText(html(false))).toBe("Position");
  });
});
