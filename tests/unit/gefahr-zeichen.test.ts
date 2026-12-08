import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LookStatus } from "@/components/look/LookBausteine";
import { StatusBadge } from "@/components/ui/StatusBadge";

// Entscheid 2026-12-08: „Gefahr“ zeigt „!“ statt „✕“ (das Kreuz las sich wie ein Schließen-Knopf). Wort, Farbe und Struktur bleiben.
const zeichen = (m: string) => m.match(/<span aria-hidden="true"[^>]*>([^<]*)</)?.[1];

describe("Gefahr-Zeichen", () => {
  it.each([
    ["StatusBadge", renderToStaticMarkup(createElement(StatusBadge, { status: "danger", label: "Fehlt" }))],
    ["LookStatus", renderToStaticMarkup(createElement(LookStatus, { ton: "danger", label: "Fehlt" }))],
  ])("%s: „!“, vor Vorlesern verborgen, das Wort bleibt", (_, m) => {
    expect(zeichen(m)).toBe("!");
    expect(m).not.toContain("✕");
    expect(m).toContain("Fehlt");
  });
});
