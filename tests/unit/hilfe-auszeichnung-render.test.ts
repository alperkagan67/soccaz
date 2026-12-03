import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Auszeichnung } from "@/app/hilfe/Auszeichnung";

const html = (text: string, werte?: Record<string, string>) => renderToStaticMarkup(createElement(Auszeichnung, { text, werte }));

describe("Hilfe: Auszeichnung als React-Elemente", () => {
  it("fett wird <strong>, ein interner Link wird ein Anker mit dem bisherigen Stil, Platzhalter werden gefüllt", () => {
    const h = html("**Preis:** {p60} und [Kontakt](/kontakt)", { p60: "40,00 €" });
    expect(h).toContain("<strong>Preis:</strong>");
    expect(h).toContain("40,00 €");
    expect(h).toMatch(/<a [^>]*href="\/kontakt"[^>]*class="text-accent-fg underline"|<a [^>]*class="text-accent-fg underline"[^>]*href="\/kontakt"/);
  });
  it("HTML und unerlaubte Ziele kommen nie als Markup an (maskiert bzw. nur Text)", () => {
    const h = html("<img src=x onerror=alert(1)> [Klick](javascript:alert(1)) [Fremd](https://boese.test)");
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img");
    expect(h).not.toContain("href=\"javascript");
    expect(h).not.toContain("boese.test\"");
  });
});
