import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ABSICHT_COOKIE, ABSICHT_PFAD } from "@/lib/einladung-absicht";

// Datenschutz: Abmelden (Menü), Konto löschen und „unter 16“ löschen das Einladungs-Absichtscookie (ABSICHT_COOKIE, Pfad ABSICHT_PFAD aus der Bibliothek),
// danach läuft signOut IMMER (finally). Alle Wege gehen über EINE Hilfsfunktion (`abmelden`); sonst darf niemand signOut direkt aufrufen.
const aufrufe = vi.hoisted(() => ({ reihenfolge: [] as string[], delete: null as unknown, signOut: null as unknown, signOutFehler: null as null | Error, deleteFehler: null as null | Error }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    delete: (arg: unknown) => {
      aufrufe.reihenfolge.push("delete");
      aufrufe.delete = arg;
      if (aufrufe.deleteFehler) throw aufrufe.deleteFehler;
    },
  }),
}));
vi.mock("@/auth", () => ({
  signOut: async (arg: unknown) => {
    aufrufe.reihenfolge.push("signOut");
    aufrufe.signOut = arg;
    if (aufrufe.signOutFehler) throw aufrufe.signOutFehler;
  },
}));

beforeEach(() => {
  aufrufe.reihenfolge = [];
  aufrufe.delete = null;
  aufrufe.signOut = null;
  aufrufe.signOutFehler = null;
  aufrufe.deleteFehler = null;
});

describe("abmelden (gemeinsame Hilfsfunktion)", () => {
  it("löscht das Cookie mit Namen und Pfad, dann signOut mit dem übergebenen Ziel", async () => {
    const { abmelden } = await import("@/server/abmelden");
    await abmelden("/unter-16");
    expect(aufrufe.delete).toEqual({ name: ABSICHT_COOKIE, path: ABSICHT_PFAD });
    expect(aufrufe.signOut).toEqual({ redirectTo: "/unter-16" });
    expect(aufrufe.reihenfolge).toEqual(["delete", "signOut"]); // zuerst das Cookie: signOut leitet weiter und wirft dabei
  });

  it("die Weiterleitung von signOut (Ausnahme) läuft durch, das Cookie ist dann schon gelöscht", async () => {
    aufrufe.signOutFehler = new Error("NEXT_REDIRECT");
    const { abmelden } = await import("@/server/abmelden");
    await expect(abmelden("/")).rejects.toThrow("NEXT_REDIRECT");
    expect(aufrufe.reihenfolge).toEqual(["delete", "signOut"]);
  });

  it("scheitert das Löschen des Cookies, läuft die Abmeldung trotzdem (finally)", async () => {
    aufrufe.deleteFehler = new Error("cookie kaputt");
    const { abmelden } = await import("@/server/abmelden");
    await abmelden("/").catch(() => undefined);
    expect(aufrufe.reihenfolge).toEqual(["delete", "signOut"]);
    expect(aufrufe.signOut).toEqual({ redirectTo: "/" });
  });
});

describe("die drei Wege nutzen die Hilfsfunktion", () => {
  it("Menü: abmeldenAction ruft abmelden('/'), Header benutzt sie", async () => {
    const { abmeldenAction } = await import("@/server/abmelden-action");
    await abmeldenAction();
    expect(aufrufe.delete).toEqual({ name: ABSICHT_COOKIE, path: ABSICHT_PFAD });
    expect(aufrufe.signOut).toEqual({ redirectTo: "/" });
    expect(readFileSync("src/components/Header.tsx", "utf8")).toContain("signOutAction={abmeldenAction}");
  });
  it("Konto löschen und unter 16 rufen abmelden mit ihrem Ziel auf", () => {
    expect(readFileSync("src/server/account-actions.ts", "utf8")).toContain('abmelden("/?konto=geloescht")');
    expect(readFileSync("src/server/actions.ts", "utf8")).toContain('abmelden("/unter-16")');
  });
});

/** Quelltext ohne Kommentare (Zeilen- und Blockkommentare), damit Erklärungen den Wächter nicht auslösen. */
const ohneKommentare = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((z) => z.replace(/(^|\s)\/\/.*$/, "")).join("\n");
const dateien = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(dir, e.name)] : []));
const direkterAufruf = (t: string) => /\bsignOut\s*\(/.test(ohneKommentare(t));

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const QUELLEN = dateien("src").map((f) => ({ f, text: readFileSync(f, "utf8") }));

describe("Wächter: kein direkter signOut-Aufruf außerhalb der Hilfsfunktion", () => {
  it("in src/ ruft nur src/server/abmelden.ts signOut( auf", () => {
    const treffer = QUELLEN.filter((q) => direkterAufruf(q.text)).map((q) => q.f.split(path.sep).join("/"));
    expect(treffer).toEqual(["src/server/abmelden.ts"]);
  });
  it("Gegenprobe: der Wächter erkennt einen direkten Aufruf, ignoriert Kommentare und Namensteile", () => {
    expect(direkterAufruf('await signOut({ redirectTo: "/" });')).toBe(true);
    expect(direkterAufruf("await  signOut ( x )")).toBe(true);
    expect(direkterAufruf("// signOut( steht nur im Kommentar\nconst a = 1;")).toBe(false);
    expect(direkterAufruf("/* signOut( */ const b = 2;")).toBe(false);
    expect(direkterAufruf("const signOutAction = 1; labels.signOut")).toBe(false);
  });
});

/** Importiert oder exportiert die Datei signOut (auch umbenannt) bzw. alles (`* as`, `export *`) aus dem Auth-Modul? Fängt Alias, Zuweisung nach Import und Re-Export. */
const importiertSignOut = (t: string) => {
  const q = ohneKommentare(t);
  return (
    /\b(import|export)\s*(type\s*)?\{[^}]*\bsignOut\b[^}]*\}\s*from\s*["'][^"']*\/?auth["']/.test(q) ||
    /\b(import\s*\*\s*as\s+\w+|export\s*\*(\s+as\s+\w+)?)\s*from\s*["'][^"']*\/?auth["']/.test(q)
  );
};

describe("Wächter: signOut wird nur in der Hilfsfunktion importiert", () => {
  it("in src/ importiert nur src/server/abmelden.ts signOut aus dem Auth-Modul (src/auth.ts definiert es)", () => {
    const treffer = QUELLEN.filter((q) => importiertSignOut(q.text)).map((q) => q.f.split(path.sep).join("/")).filter((f) => f !== "src/auth.ts");
    expect(treffer).toEqual(["src/server/abmelden.ts"]);
  });
  it("Gegenprobe: Alias, Namensraum-Import und Re-Export werden erkannt, andere Importe und Kommentare nicht", () => {
    expect(importiertSignOut('import { signOut } from "@/auth";')).toBe(true);
    expect(importiertSignOut('import { auth, signOut as raus } from "@/auth";')).toBe(true);
    expect(importiertSignOut('import * as a from "@/auth";')).toBe(true);
    expect(importiertSignOut('export { signOut } from "@/auth";')).toBe(true);
    expect(importiertSignOut('export * from "@/auth";')).toBe(true);
    expect(importiertSignOut('import { auth, signIn } from "@/auth";')).toBe(false);
    expect(importiertSignOut('// import { signOut } from "@/auth";')).toBe(false);
    expect(importiertSignOut('const x = { signOut: 1 }; import { y } from "./other";')).toBe(false);
  });
});
