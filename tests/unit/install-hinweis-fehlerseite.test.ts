import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 552: auf Fehlerseiten stand der Installieren-Hinweis über der Meldung. Die Fehlerseiten markieren sich, der Hinweis blendet sich dort aus.
const lies = (p: string) => readFileSync(p, "utf8");

describe("Installieren-Hinweis auf Fehlerseiten", () => {
  it.each(["src/app/not-found.tsx", "src/app/spiele/[id]/not-found.tsx", "src/app/error.tsx"])("%s markiert sich als Fehlerseite", (datei) => {
    expect(lies(datei)).toMatch(/<section [^>]*data-fehlerseite/);
  });
  it("globals.css blendet den Hinweis aus, solange eine Fehlerseite zu sehen ist (kein Merken als geschlossen)", () => {
    expect(lies("src/app/globals.css")).toContain('body:has([data-fehlerseite]:not([style*="display: none"]):not([style*="display: none"] *)) aside[aria-label="App installieren"] { display: none; }');
    expect(lies("src/components/InstallHint.tsx")).toContain('aria-label="App installieren"'); // an diesem Namen hängt die Regel
  });
});
