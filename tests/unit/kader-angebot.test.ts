import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KaderAngebot } from "@/app/teams/[slug]/KaderAngebot";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

const offers = [{ id: "0b0e2a9c-1111-4222-8333-444455556666", name: "Hallencup", startsAt: new Date("2026-12-12T09:00:00Z") }];
const html = (locale: "de" | "en", o = offers) => renderToStaticMarkup(createElement(KaderAngebot, { locale, offers: o }));

describe("Kader-Angebot auf der Teamseite", () => {
  it("deutsch: Knopf 'Zum Turnier: Kader beitreten' auf die Turnierseite, ohne Parameter (kein Token, kein Rücksprungziel)", () => {
    const h = html("de");
    expect(h).toContain("Hallencup");
    expect(h).toContain("Zum Turnier: Kader beitreten");
    const links = h.match(/<a [^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain(`href="/turniere/${offers[0].id}"`);
    expect(zahlungsWorte(h)).toEqual([]);
  });
  it("englisch", () => {
    expect(html("en")).toContain("Go to tournament: join squad");
    expect(html("en")).not.toContain("Kader beitreten");
  });
  it("nach dem Beitritt per Teamlink geht es auf die Teamseite, ohne Token in der Adresse", () => {
    const actions = readFileSync("src/server/actions.ts", "utf8");
    const join = actions.slice(actions.indexOf("export async function joinTeamAction"), actions.indexOf("export async function createRequestAction"));
    expect(join).toContain("redirect(`/teams/${slug}`);");
  });
  it("ohne Angebot: gar nichts", () => {
    expect(html("de", [])).toBe("");
  });
  it("die Teamseite fragt nur für Angemeldete und entscheidet im Server (eine Funktion)", () => {
    const page = readFileSync("src/app/teams/[slug]/page.tsx", "utf8");
    expect(page).toContain("const kaderAngebote = user ? await kaderBeitrittAngebote(user.id, team.id) : [];");
    expect(page).toContain("{kaderAngebote.length > 0 && <KaderAngebot locale={await getLocale()} offers={kaderAngebote} />}");
  });
});
