import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UserMenu, UserMenuContent, type UserMenuProps } from "@/components/UserMenu";

// M2-4a: Struktur des Konto-Menüs als statisches Markup (vitest läuft ohne DOM; Tastatur, Fokus und Schließen: tests/e2e/user-menu.spec.ts).
const labels = { games: "Meine Spiele", profile: "Mein Profil", venue: "Meine Halle", settings: "Konto und Einstellungen", notifications: "Benachrichtigungen", admin: "Admin", signOut: "Abmelden", signingOut: "Wird abgemeldet …", help: "Hilfe", account: "Konto", unread: "ungelesen" };
const base: UserMenuProps = { name: "Alex Beispiel", userId: "u-1", avatarUrl: null, unread: 0, showAdmin: false, showVenue: false, labels, signOutAction: async () => {} };
const menu = (p: Partial<UserMenuProps> = {}) => renderToStaticMarkup(createElement(UserMenu, { ...base, ...p }));
const content = (p: Partial<UserMenuProps> & { signOutPending?: boolean } = {}) => renderToStaticMarkup(createElement(UserMenuContent, { ...base, ...p }));

describe("UserMenu (M2-4a)", () => {
  it("Anfangsbuchstabe im Kreis steht nicht als Text, sondern als CSS-Inhalt (axe label-content-name-mismatch, Backlog 292)", () => {
    const m = menu({ name: "Sven Spieler" });
    expect(m).toContain('data-initial="S"');
    expect(m).toContain("after:content-[attr(data-initial)]");
    expect(m).not.toMatch(/aria-hidden="true"[^>]*>S</); // kein Textknoten "S" im Kreis
    expect(m).toContain("Konto: Sven");
    expect(m).toContain(">Sven<"); // der sichtbare Vorname bleibt, der Name "Konto: Sven" enthält ihn
  });

  it("Knopf und Popover sind verknüpft (popovertarget = id) und das Popover ist nativ (popover=auto)", () => {
    const m = menu();
    const target = /popovertarget="([^"]+)"/i.exec(m)?.[1];
    expect(target).toBeTruthy();
    expect(m).toContain(`id="${target}"`);
    expect(m).toContain('popover="auto"');
    expect(m).toContain('aria-haspopup="menu"');
    expect(m).toContain('aria-expanded="false"');
    expect(m).toContain('data-testid="user-menu-button"');
  });

  it("vor der Hydration (und ohne Skript) steht der Inhalt im Popover: der native Knopf öffnet nichts Leeres (B-01)", () => {
    const m = menu();
    expect(m).toContain('role="menu"');
    expect((m.match(/role="menuitem"/g) ?? []).length).toBe(6);
  });

  it("ohne Popover-Unterstützung bleibt das Popover verborgen (B-04)", () => {
    expect(menu()).toContain("not-supports-[selector(:popover-open)]:hidden");
  });

  it("niedrige Fenster: Popover scrollt innen (B-02); Rand in --rim und kräftiger Schatten (Punkt 10)", () => {
    const m = menu();
    expect(m).toContain("overflow-y-auto");
    expect(m).not.toContain("overflow-visible");
    expect(m).toContain("border-rim");
    expect(m).toContain("shadow-2xl");
  });

  it("Knopf mindestens 44 px hoch (Tippziel), kein altes btn-ghost mit 36 px; Name mit Konto-Label und Chevron", () => {
    const m = menu();
    expect(m).toContain("min-h-[var(--tap)]");
    expect(m).not.toContain("!min-h-9");
    expect(m).toContain('aria-label="Konto: Alex"');
    expect(m).toMatch(/<svg[^>]*aria-hidden/);
    expect(m).toContain("group-aria-expanded:rotate-180");
    expect(m).toContain("aria-expanded:bg-panel2");
  });

  it("Anzeige: Initiale ohne Bild, Bild mit leerem alt wenn vorhanden; Vorname gekürzt", () => {
    expect(menu()).toContain('data-initial="A"'); // Initiale als CSS-Inhalt (Backlog 292)
    expect(menu({ avatarUrl: "/a.png" })).toContain('src="/a.png"');
    expect(menu({ avatarUrl: "/a.png" })).toContain('alt=""');
    expect(menu()).toContain(">Alex</span>");
  });
});

describe("UserMenuContent (M2-4a)", () => {
  it("Test-IDs unverändert, Name steht als Titel AUSSERHALB von role=menu, das Menü trägt den Namen (B-05)", () => {
    const c = content();
    expect(c).toContain('data-testid="user-menu"');
    const title = /<p id="([^"]+)"[^>]*data-testid="user-menu-name"/.exec(c);
    expect(title).toBeTruthy();
    expect(c).toContain(`<div role="menu" aria-labelledby="${title![1]}"`);
    expect(c.indexOf('data-testid="user-menu-name"')).toBeLessThan(c.indexOf('role="menu"'));
  });

  it("im Menü nur Einträge und Trenner: kein <p>, Formular als none, zwei Trenner (Gruppen), sechs Einträge für Spieler", () => {
    const c = content();
    const inner = c.slice(c.indexOf('role="menu"'));
    expect(inner).not.toContain("<p ");
    expect(inner).toContain('<form role="none"');
    expect((inner.match(/role="separator"/g) ?? []).length).toBe(2);
    expect((inner.match(/role="menuitem"/g) ?? []).length).toBe(6);
    expect((c.match(/min-h-\[var\(--tap\)\]/g) ?? []).length).toBe(6);
  });

  it("Reihenfolge (Textentscheid t9): Meine Spiele, Mein Profil, [Meine Halle], [Admin], Trenner, Benachrichtigungen, Konto, Hilfe, Trenner, Abmelden", () => {
    const c = content({ showAdmin: true, showVenue: true });
    const marks = ['href="/app"', 'href="/spieler/u-1"', 'href="/halle"', 'href="/admin"', 'role="separator"', "/app/benachrichtigungen", "/app/einstellungen", "/hilfe", "Abmelden"];
    const at = marks.map((s) => c.indexOf(s));
    for (let i = 1; i < at.length; i++) expect(at[i], `Schritt ${i}: ${marks[i]}`).toBeGreaterThan(at[i - 1]);
    expect(c.lastIndexOf('role="separator"')).toBeGreaterThan(c.indexOf("/hilfe")); // zweiter Trenner vor Abmelden
    expect((c.match(/role="menuitem"/g) ?? []).length).toBe(8);
  });

  it("Mein Profil ist ein eigener Eintrag mit Ziel /spieler/<id>; Mein Bereich gibt es nicht mehr", () => {
    const c = content();
    expect(c).toContain('href="/spieler/u-1"');
    expect(c).toContain(">Mein Profil<");
    expect(c).not.toContain("Mein Bereich");
    expect(c).toContain(">Meine Spiele<");
  });

  it("Guthaben gibt es im Konto-Menü nicht mehr (012 M6a, Vertrag 013 AC-14): kein Eintrag, kein Betrag, kein Link", () => {
    const c = content();
    expect(c).not.toContain("/app/guthaben");
    expect(c).not.toContain("Guthaben");
    expect(c).not.toMatch(/d,dds?€/);
  });

  it("Ziele und Beschriftungen (Beschriftungen kommen von der Seite)", () => {
    const c = content({ labels: { ...labels, games: "Spiele X" } });
    for (const href of ["/app", "/spieler/u-1", "/app/benachrichtigungen", "/app/einstellungen", "/hilfe"]) expect(c).toContain(`href="${href}"`);
    expect(c).toContain("Spiele X");
  });

  it("Halle anmelden: nur mit showVenueSignup und ohne eigene Halle, führt zu /halle/anfragen", () => {
    const mit = { ...labels, venueSignup: "Halle anmelden" };
    const html = (o: Partial<UserMenuProps>) => content({ ...o, labels: mit });
    expect(html({})).not.toContain("/halle/anfragen");
    expect(html({ showVenueSignup: true })).toContain('href="/halle/anfragen"');
    expect(html({ showVenueSignup: true })).toContain(">Halle anmelden<");
    expect(html({ showVenueSignup: true, showVenue: true })).not.toContain("/halle/anfragen");
    expect(content({ showVenueSignup: true })).not.toContain("/halle/anfragen"); // ohne Beschriftung kein Eintrag
  });

  it("Meine Halle nur für Hallenbetreiber, Admin nur mit showAdmin (Text bleibt Admin)", () => {
    expect(content()).not.toContain('href="/halle"');
    expect(content()).not.toContain('href="/admin"');
    expect(content({ showVenue: true })).toContain('href="/halle"');
    expect(content({ showVenue: true })).toContain(">Meine Halle<");
    expect(content({ showAdmin: true })).toContain('href="/admin"');
    expect(content({ showAdmin: true })).toContain(">Admin<");
    expect((content({ showAdmin: true }).match(/role="menuitem"/g) ?? []).length).toBe(7);
  });

  it("Ungelesen-Zähler: nur wenn > 0, ab 10 als 9+, text-sm (≥ 14 px), Zahl aria-hidden und zusätzlich als Text N ungelesen (B-06)", () => {
    expect(content()).not.toContain("rounded-full bg-accent");
    expect(content()).not.toContain("sr-only");
    const c = content({ unread: 3 });
    expect(c).toMatch(/aria-hidden="true"[^>]*text-sm[^>]*>3</);
    expect(c).toMatch(/class="sr-only">\s*3 ungelesen/);
    expect(c).not.toContain("text-xs");
    const many = content({ unread: 12 });
    expect(many).toMatch(/>9\+</);
    expect(many).toMatch(/12 ungelesen/); // vorgelesen wird die genaue Zahl
  });

  it("Abmelden ist ein Absenden-Knopf im Formular (funktioniert auch ohne Skript), Rolle menuitem", () => {
    expect(content()).toMatch(/<form[^>]*role="none"[^>]*><button role="menuitem" type="submit"/);
  });

  it("Backlog 573: während des Abmeldens beschriftet und für einen zweiten Klick gesperrt, ohne den Fokus zu verlieren", () => {
    const c = content({ signOutPending: true });
    expect(c).toMatch(/<button role="menuitem" type="submit"[^>]*aria-disabled="true"[^>]*>Wird abgemeldet …<\/button>/);
    expect(c).not.toMatch(/<button[^>]*\sdisabled(=|\s|>)/); // aria-disabled statt disabled: der Fokus bleibt
    expect(content()).not.toContain('aria-disabled="true"');
    expect(content()).not.toContain("Wird abgemeldet");
  });

  it("Backlog 573: während des Abmeldens sind auch die übrigen Einträge gesperrt (kein Wegnavigieren)", () => {
    const alle = { signOutPending: true, showVenue: true, showAdmin: true };
    expect((content(alle).match(/role="menuitem"/g) ?? []).length).toBe(8);
    expect((content(alle).match(/aria-disabled="true"/g) ?? []).length).toBe(8);
    const anmeldenHalle = content({ signOutPending: true, showVenueSignup: true, labels: { ...labels, venueSignup: "Halle anmelden" } });
    expect((anmeldenHalle.match(/aria-disabled="true"/g) ?? []).length).toBe((anmeldenHalle.match(/role="menuitem"/g) ?? []).length);
  });

  it("Backlog 573: gesperrte Einträge zeigen keinen Zeiger, der zum Klicken einlädt", () => {
    const gesperrt = content({ signOutPending: true });
    expect((gesperrt.match(/cursor-not-allowed/g) ?? []).length).toBe((gesperrt.match(/role="menuitem"/g) ?? []).length);
    expect(content()).not.toContain("cursor-not-allowed");
  });

  it("Backlog 573: die Ansage steht schon vorher leer bereit und außerhalb von role=menu", () => {
    expect(content()).toMatch(/<\/form><\/div><span role="status"[^>]*><\/span>/);
    expect(content({ signOutPending: true })).toMatch(/<\/form><\/div><span role="status" class="sr-only">Wird abgemeldet …<\/span>/);
  });
});
