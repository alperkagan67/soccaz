import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LobbyAktionsleiste } from "@/app/lobby/[id]/LobbyAktionsleiste";

// PR1 (CI L8): Vor der Hydration, also im HTML vom Server, gibt es KEINE Leiste. Sie entscheidet erst im Browser (Messung), ob sie neben dem echten Hauptknopf steht;
// so sehen Nutzer auf langsamen Handys nie kurz zwei Hauptknöpfe.
describe("LobbyAktionsleiste im Server-HTML", () => {
  it("rendert nur die unsichtbare Marke, nie die Leiste oder einen Knopf", () => {
    const html = renderToString(createElement(LobbyAktionsleiste, { leiste: { aktion: "ersatz", text: "Als Einspringer beitreten", ziel: "#x", sichtbar: "#x", alsLink: false } }));
    expect(html).toContain('data-testid="lobby-leiste-marke"');
    expect(html).not.toContain("data-lobby-leiste");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Als Einspringer beitreten");
  });
});
