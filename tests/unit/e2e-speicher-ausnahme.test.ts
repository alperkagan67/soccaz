import { describe, expect, it } from "vitest";
import { AUSNAHME_INSTALLHINWEIS, fremdeSpeicherEintraege } from "../e2e/speicher";

describe("e2e-Helfer fremderBrowserSpeicher: eine benannte Ausnahme (Installhinweis, fällt mit A2 Teil 3 weg)", () => {
  it("die Ausnahme sind genau diese zwei exakten Schlüssel", () => {
    expect(AUSNAHME_INSTALLHINWEIS).toEqual({ local: ["installHinweis.besuche"], session: ["installHinweis.besuch"] });
  });
  it("die zwei Installhinweis-Merker allein sind kein Fund", () => {
    expect(fremdeSpeicherEintraege({ local: ["installHinweis.besuche"], session: ["installHinweis.besuch"] })).toEqual([]);
    expect(fremdeSpeicherEintraege({ local: [], session: [] })).toEqual([]);
  });
  it("Gegenprobe: jeder fremde Schlüssel ist rot, auch neben den erlaubten", () => {
    expect(fremdeSpeicherEintraege({ local: ["installHinweis.besuche", "soccaz.maxTier"], session: ["assistent:willkommen"] })).toEqual(["local:soccaz.maxTier", "session:assistent:willkommen"]);
  });
  it("kein Präfix, kein Muster, keine Verwechslung der Speicher: andere Installhinweis-Schlüssel und vertauschte Art sind rot", () => {
    expect(fremdeSpeicherEintraege({ local: ["installHinweis.aktion", "installHinweis.besuche2", "installHinweis.besuch"], session: ["installHinweis.besuche"] })).toEqual([
      "local:installHinweis.aktion",
      "local:installHinweis.besuche2",
      "local:installHinweis.besuch",
      "session:installHinweis.besuche",
    ]);
  });
});
