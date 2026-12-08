import { describe, expect, it } from "vitest";
import { maskiereGruppe, zeigtFelder } from "@/lib/profil-felder";

const privat = { userId: "p", profilOffen: false, position: "Angriff", elo: 1300, isVerifiedPro: true };
const offen = { userId: "o", profilOffen: true, position: "Tor", elo: 1100, isVerifiedPro: false };
const fremder = { id: "x", plattformAdmin: false };

describe("Profilsicht: Fremder sieht nie mehr als das Profil", () => {
  it("Fremder: privates Profil nur mit Namen und Kennung, offenes Profil voll", () => {
    const [p, o] = maskiereGruppe([privat, offen], fremder);
    expect(p).toMatchObject({ userId: "p", position: null, elo: null, isVerifiedPro: false, felderSichtbar: false });
    expect(o).toMatchObject({ position: "Tor", elo: 1100, felderSichtbar: true });
  });
  it("Mitglied derselben Gruppe sieht auch das private Profil", () => {
    const [p] = maskiereGruppe([privat, { ...offen, userId: "x" }], fremder);
    expect(p).toMatchObject({ position: "Angriff", elo: 1300, isVerifiedPro: true, felderSichtbar: true });
  });
  it("Inhaber und Plattform-Admin sehen es; Gast und fehlende Kennung nie", () => {
    expect(maskiereGruppe([privat], { id: "p", plattformAdmin: false })[0].felderSichtbar).toBe(true);
    expect(maskiereGruppe([privat], { id: "a", plattformAdmin: true })[0].felderSichtbar).toBe(true);
    expect(maskiereGruppe([privat], { id: null, plattformAdmin: false })[0].felderSichtbar).toBe(false);
    expect(zeigtFelder(privat, { id: "", plattformAdmin: true }, ["p"])).toBe(false);
  });
  it("isPro (Board) wird ebenfalls maskiert", () => {
    const [b] = maskiereGruppe([{ userId: "p", profilOffen: false, isPro: true }], fremder);
    expect(b.isPro).toBe(false);
  });
});

describe("maskiereGruppe: Spielzahl", () => {
  const p = { userId: "p", profilOffen: false, position: "Angriff", elo: 1400, matches: 7, isVerifiedPro: true };
  it("Fremde sehen bei privatem Profil keine Spielzahl (0), Inhaber und offene Profile schon", () => {
    expect(maskiereGruppe([p], { id: "x", plattformAdmin: false })[0]).toMatchObject({ matches: 0, elo: null, position: null, isVerifiedPro: false, felderSichtbar: false });
    expect(maskiereGruppe([p], { id: "p", plattformAdmin: false })[0]).toMatchObject({ matches: 7, felderSichtbar: true });
    expect(maskiereGruppe([{ ...p, profilOffen: true }], { id: null, plattformAdmin: false })[0].matches).toBe(7);
  });
});
