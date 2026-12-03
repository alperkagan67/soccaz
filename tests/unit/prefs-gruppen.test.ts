import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/notification-types";

// Benachrichtigungen in Gruppen. Wichtig: Jede abschaltbare Art braucht GENAU EIN Häkchen, sonst schaltet das Speichern sie still ab (savePrefsAction wertet fehlende Häkchen als AUS).
vi.mock("@/server/actions", () => ({ savePrefsAction: async () => ({}) }));
const { PrefsForm } = await import("@/app/app/einstellungen/PrefsForm");

const alle = Object.keys(NOTIFICATION_TYPES) as NotificationType[];
const optional = alle.filter((t) => NOTIFICATION_TYPES[t].optional);
const html = (disabledTypes: string[] = []) => renderToStaticMarkup(createElement(PrefsForm, { push: true, email: true, disabledTypes, pushDa: true, submitLabel: "x" }));

describe("PrefsForm: Gruppen", () => {
  it("jede abschaltbare Art hat genau ein Häkchen, keine Pflicht-Art hat eines", () => {
    const s = html();
    for (const t of alle) expect(s.split(`name="type:${t}"`).length - 1, t).toBe(optional.includes(t) ? 1 : 0);
  });
  it("vier Zwischenüberschriften in fester Reihenfolge, jede Gruppe hat Häkchen", () => {
    const s = html();
    const stellen = ["Spielsuche und Anfragen", "Team", "Spiele", "Sonstiges"].map((t) => s.indexOf(`>${t}</legend>`));
    expect(stellen.every((i) => i > 0)).toBe(true);
    expect([...stellen].sort((a, b) => a - b)).toEqual(stellen);
    for (const gruppe of s.split("<fieldset").slice(1).filter((g) => g.includes('name="type:'))) expect(gruppe).toContain("<legend");
  });
  it("abgewählte Arten bleiben abgewählt", () => {
    const s = html(["team.joined"]);
    const feld = (t: string) => s.match(new RegExp(`<input[^>]*name="type:${t.replace(".", "\.")}"[^>]*>`))![0];
    expect(feld("team.joined")).not.toContain("checked");
    expect(feld("team.complete")).toContain("checked");
  });
});
