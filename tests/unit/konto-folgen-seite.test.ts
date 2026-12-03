import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KontoFolgen } from "@/server/konto-folgen";

// T7 B: Anzeige der Folgen vor dem Löschen. Die Vorschau ist nur Anzeige: Wirft sie, bleibt das Formular, und die Lösch-Aktion läuft unabhängig davon.
const m = vi.hoisted(() => ({ kontoFolgen: vi.fn(), deleteAccount: vi.fn(), signOut: vi.fn() }));
vi.mock("@/server/konto-folgen", () => ({ kontoFolgen: m.kontoFolgen }));
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "ich" }) }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false }));
vi.mock("@/app/app/einstellungen/ProfileForm", () => ({ DeleteAccountForm: () => createElement("form", { "data-testid": "loeschen" }) }));
vi.mock("@/server/account", () => ({ deleteAccount: m.deleteAccount, setzeGastProfil: vi.fn(), updateProfile: vi.fn() }));
vi.mock("@/auth", () => ({ signOut: m.signOut }));
vi.mock("@/server/teams", () => ({ DomainError: class DomainError extends Error {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { default: Seite } = await import("@/app/app/einstellungen/konto-loeschen/page");
const { KontoFolgenListe } = await import("@/app/app/einstellungen/konto-loeschen/KontoFolgenListe");
const { deleteAccountAction } = await import("@/server/account-actions");
const { DomainError } = await import("@/server/teams");
const html = async () => renderToStaticMarkup(await Seite());
const liste = (folgen: KontoFolgen | null) => renderToStaticMarkup(createElement(KontoFolgenListe, { folgen }));
const bestaetigt = () => {
  const f = new FormData();
  f.set("confirm", "LÖSCHEN");
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Konto löschen: Folgen vorab", () => {
  it("ohne Teams und Hindernisse: nur das Formular", async () => {
    m.kontoFolgen.mockResolvedValue({ hindernisse: [], teams: [] });
    const s = await html();
    expect(m.kontoFolgen).toHaveBeenCalledWith("ich");
    expect(s).toContain('data-testid="loeschen"');
    expect(s).not.toContain("folgen-");
  });
  it("Hindernisse mit Weg und Teams mit Folge; das Formular bleibt sichtbar", async () => {
    m.kontoFolgen.mockResolvedValue({
      hindernisse: [{ text: "Mach erst jemanden zum Admin.", weg: { href: "/teams/alpha", label: "Zum Team" } }, { text: "Ohne Weg." }],
      teams: [{ name: "Alpha", slug: "alpha", folge: "erst-uebergeben" }, { name: "Beta", slug: "beta", folge: "aufgeloest" }],
    });
    const s = await html();
    for (const teil of ["Vorher noch zu erledigen", "Mach erst jemanden zum Admin.", "Zum Team", "Ohne Weg.", "Deine Teams", "wird aufgelöst, weil du das einzige Mitglied bist", 'href="/teams/beta"', 'data-testid="loeschen"']) expect(s, teil).toContain(teil);
    expect(s.indexOf("Vorher noch zu erledigen")).toBeLessThan(s.indexOf('data-testid="loeschen"'));
  });
  it("je Team eine fließende Zeile: Name, Trennpunkt, Folge", () => {
    const s = liste({ hindernisse: [], teams: [{ name: "Alpha", slug: "alpha", folge: "verlassen" }] });
    const zeile = s.match(/<li>.*?<\/li>/)![0];
    expect(zeile.replace(/<[^>]+>/g, "")).toBe("Alpha · du verlässt das Team, es bleibt bestehen");
    expect(zeile).not.toMatch(/<(p|div)\b|inline-flex|class="[^"]*\bblock\b/); // nichts, was die Zeile umbricht
  });
  it("Vorschau wirft: Hinweis und Formular, Protokoll ohne Fehlertext", async () => {
    m.kontoFolgen.mockRejectedValue(new Error("geheime Einzelheit zu ich"));
    const s = await html();
    expect(s).toContain("Die Vorschau ist gerade nicht verfügbar.");
    expect(s).toContain('data-testid="loeschen"');
    expect(console.error).toHaveBeenCalledWith("konto-folgen: Vorschau nicht verfügbar", "Error");
    expect(liste(null)).not.toContain("geheime");
  });
  it("Vorschau wirft: Löschen läuft trotzdem, ohne die Vorschau zu fragen", async () => {
    m.kontoFolgen.mockRejectedValue(new Error("kaputt"));
    m.deleteAccount.mockResolvedValue(undefined);
    await deleteAccountAction({}, bestaetigt()).catch(() => null); // redirect wirft
    expect(m.deleteAccount).toHaveBeenCalledWith("ich");
    expect(m.signOut).toHaveBeenCalled();
    expect(m.kontoFolgen).not.toHaveBeenCalled();
  });
  it("Vorschau wirft: eine nötige Abweisung kommt trotzdem von der Löschung selbst", async () => {
    m.kontoFolgen.mockRejectedValue(new Error("kaputt"));
    m.deleteAccount.mockRejectedValue(new DomainError("Bitte mache zuerst jemanden zum Admin."));
    expect(await deleteAccountAction({}, bestaetigt())).toEqual({ error: "Bitte mache zuerst jemanden zum Admin." });
    expect(m.signOut).not.toHaveBeenCalled();
  });
  it("die Seite nimmt keine Kennung aus der Adresse; Aktion und Löschung kennen die Vorschau nicht", () => {
    expect(readFileSync("src/app/app/einstellungen/konto-loeschen/page.tsx", "utf8")).not.toMatch(/searchParams|params\b/);
    for (const f of ["src/server/account.ts", "src/server/account-actions.ts"]) expect(readFileSync(f, "utf8"), f).not.toContain("konto-folgen");
  });
});
