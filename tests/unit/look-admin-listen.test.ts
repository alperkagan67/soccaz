import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { kennungKurz } from "@/app/admin/AdminListenLook";

// L9 Teil 2 (Backlog 426/425): Nutzer, Moderation und Protokoll im neuen Look. Schalter AUS = Zeichen für Zeichen die bisherigen Seiten; Aktionen, Rechte und Server bleiben unberührt.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const nutzer = lesen("src/app/admin/nutzer/page.tsx");
const moderation = lesen("src/app/admin/moderation/page.tsx");
const protokoll = lesen("src/app/admin/protokoll/page.tsx");
const liste = lesen("src/app/admin/AdminListenLook.tsx");
const mehr = lesen("src/app/admin/MehrMenue.tsx");

describe("Weiche und Rechte", () => {
  it("jede Seite hat genau eine Weiche und behält ihre Rechteprüfung wörtlich", () => {
    for (const [name, quelle] of [["nutzer", nutzer], ["moderation", moderation], ["protokoll", protokoll]] as const) {
      expect(quelle.match(/const imLook = await lookAn\(\);/g), name).toHaveLength(1);
      expect(quelle, name).toContain('import { lookAn } from "@/server/look-schalter";');
    }
    expect(nutzer).toContain('const me = await requirePermission("admin", "/admin/nutzer");');
    expect(moderation).toContain('await requirePermission("moderation", "/admin/moderation");');
    expect(protokoll).toContain('await requirePermission("admin", "/admin/protokoll");');
  });
  it("der Zweig für AUS steht wörtlich (Zeilen, Kennungen, Aktionen, Texte)", () => {
    for (const z of [
      '<li key={u.id} className="card space-y-2" data-testid={`user-${u.email}`}>',
      '<UserActions userId={u.id} role={u.role} banned={Boolean(u.bannedAt)} pro={u.isVerifiedPro} isSelf={u.id === me.id} canSetRole={isOwner(me) && !u.isOwner} />',
      '<h1 className="text-2xl font-bold">Nutzer</h1>',
      '<p className="card text-muted">Keine Nutzer gefunden.</p>',
    ]) expect(nutzer, z).toContain(z);
    for (const z of ['<li key={c.id} className="card space-y-2" data-testid="moderation-item">', "<ModerationButtons commentId={c.id} />", '<p className="card text-muted">Nichts zu prüfen.</p>']) expect(moderation, z).toContain(z);
    for (const z of ['<li key={r.id} className="card text-sm">', '<summary className="cursor-pointer text-xs text-muted">Vorher und nachher</summary>', '<p className="card text-muted">Keine Einträge.</p>', "{r.entityId.slice(0, 8)}"]) expect(protokoll, z).toContain(z);
  });
  it("die Aktionen kommen unverändert von der Seite: der Look-Zweig nutzt dieselben Bausteine mit denselben Eigenschaften", () => {
    expect(nutzer.match(/<UserActions /g)).toHaveLength(2);
    expect(nutzer.match(/setOrganizerAction\.bind\(null, u\.id, !u\.isOrganizer\)/g)).toHaveLength(2);
    expect(moderation.match(/<ModerationButtons commentId=\{c\.id\} \/>/g)).toHaveLength(2);
  });
});

describe("Darstellung ohne Logik", () => {
  it("die Zeilen im Look enthalten keine Aktions-, Rechte- oder Datenlogik", () => {
    expect(liste).not.toMatch(/@\/server\/|"use server"|requirePermission|canUser|fetch\(|process\.env|dangerouslySetInnerHTML/);
    expect(mehr).not.toMatch(/@\/server\/|requirePermission|canUser|fetch\(/);
  });
  it("das Mehr-Menü ist ein details-Element, ab 1024 px offen (kein Rechtebezug)", () => {
    expect(mehr).toContain('matchMedia("(min-width: 1024px)")');
    expect(mehr).toContain("<details ref={ref}");
    expect(mehr).toContain("<summary");
  });
  it("alle Aktionen sind im Menü enthalten (Kinder durchgereicht)", () => {
    expect(mehr).toContain("{children}");
    expect(liste).toContain("<MehrMenue>{aktionen}</MehrMenue>");
  });
});

describe("Kennung im Protokoll (Backlog 425)", () => {
  it("eine UUID bleibt kurz, mit der Langform im Titel", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    expect(kennungKurz(id)).toEqual({ text: "123e4567", titel: id });
  });
  it("ein Schlüsselname bleibt vollständig", () => {
    expect(kennungKurz("look_start_enabled")).toEqual({ text: "look_start_enabled" });
  });
  it("„Vorher und nachher“ erscheint nur bei Inhalt", () => {
    expect(liste).toContain("hatInhalt(vorher) || hatInhalt(nachher)");
    expect(liste).toContain("Object.keys(v as object).length === 0");
  });
});

describe("Moderation: Kommentartext im Look wie bisher (Zeilenumbrüche und lange Wörter)", () => {
  const css = readFileSync(path.join(root, "src/app/admin/admin-look.css"), "utf8");
  it("der bisherige Text (whitespace-pre-line, break-words) bleibt im AUS-Zweig; der Look-Text bricht Zeilen und lange Wörter gleich oder strenger um", () => {
    expect(moderation).toContain('<p className="whitespace-pre-line break-words text-sm">{c.body}</p>');
    const regel = /\.lk-admin-text \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(regel).toContain("white-space: pre-line");
    expect(regel).toContain("overflow-wrap: anywhere");
  });
});
