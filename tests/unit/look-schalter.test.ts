import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Schalter look_start_enabled: AUS = die Kinder kommen Zeichen für Zeichen unverändert zurück (kein Marker, keine Hülle); AN = Look-Hülle mit Marker.
const zustand = vi.hoisted(() => ({ wert: undefined as unknown }));
vi.mock("@/server/settings", () => ({ getSetting: async (_k: string, standard: unknown) => (zustand.wert === undefined ? standard : zustand.wert) }));
vi.mock("@/app/app/turniere/neu/anzeige-font", () => ({ anzeige: { variable: "schrift-anzeige" } }));

import { Look } from "@/components/look/Look";
import { lookAn } from "@/server/look-schalter";

const kinder = () => createElement("section", { "data-testid": "inhalt" }, createElement("h1", null, "Meine Spiele"), createElement("button", { className: "btn btn-primary" }, "Weiter"));
const html = async () => renderToStaticMarkup(await Look({ children: kinder() }));

describe("Look: Schalter look_start_enabled", () => {
  beforeEach(() => {
    zustand.wert = undefined;
  });
  it("Standard (nicht gesetzt) ist AUS", async () => {
    expect(await lookAn()).toBe(false);
  });
  it("nur der Wert true schaltet ein (nicht „true“ als Text, nicht 1)", async () => {
    zustand.wert = "true";
    expect(await lookAn()).toBe(false);
    zustand.wert = 1;
    expect(await lookAn()).toBe(false);
    zustand.wert = true;
    expect(await lookAn()).toBe(true);
  });
  it("AUS: das Markup ist genau das der Kinder, ohne Hülle und ohne Marker", async () => {
    zustand.wert = false;
    expect(await html()).toBe(renderToStaticMarkup(kinder()));
    expect(await html()).not.toMatch(/data-look|class="look/);
  });
  it("AN: dieselben Kinder stehen in der Look-Hülle mit Marker und Schriftklasse", async () => {
    zustand.wert = true;
    const m = await html();
    expect(m).toContain("data-look");
    expect(m).toMatch(/class="look schrift-anzeige"/);
    expect(m).toContain(renderToStaticMarkup(kinder()));
  });
});
