import { describe, expect, it } from "vitest";
import { pausesFrom, resumeFloor, RESUME_GRACE_MS, type Pause, type ResumeInfo } from "@/server/pause-resume";

// Backlog 218: Es zählen höchstens die letzten 10 Pausen. Bei 11 fällt die älteste aus dem Fenster, ihre Fristen bekommen keine Karenz mehr.
const START = Date.parse("2026-01-10T00:00:00Z");
const MIN = 60_000;
const ABSTAND = 6 * 60 * MIN; // weit über der Karenz: die Pausen werden nicht zusammengeführt
const aus = (i: number) => new Date(START + i * ABSTAND);
const an = (i: number) => new Date(aus(i).getTime() + 20 * MIN);
const ereignisse = (anzahl: number) =>
  Array.from({ length: anzahl }, (_, i) => [
    { action: "card_switch.off", at: aus(i) },
    { action: "card_switch.on", at: an(i) },
  ]).flat();
const pause = (i: number): Pause => ({ offAt: aus(i), onAt: an(i), until: new Date(an(i).getTime() + RESUME_GRACE_MS) });
const info = (pauses: Pause[]): ResumeInfo => ({ ...pauses[pauses.length - 1], pauses });

const fristIn = (i: number) => new Date(aus(i).getTime() + 10 * MIN); // läuft während Pause i ab
const ANSTOSS = new Date(START + 100 * ABSTAND); // kein Deckel
const karenz = (i: number) => ({ due: pause(i).until, capped: false });

describe("Pausen-Fenster: höchstens 10 Pausen", () => {
  it("bei genau 10 Pausen bleibt auch die älteste", () => {
    const p = pausesFrom(ereignisse(10));
    expect(p).toEqual(Array.from({ length: 10 }, (_, i) => pause(i)));
    expect(resumeFloor(fristIn(0), ANSTOSS, info(p))).toEqual(karenz(0));
  });

  it("bei 11 Pausen fällt genau die älteste heraus", () => {
    const p = pausesFrom(ereignisse(11));
    expect(p).toEqual(Array.from({ length: 10 }, (_, i) => pause(i + 1)));
    // Frist in der herausgefallenen Pause: unverändert, keine Karenz
    expect(resumeFloor(fristIn(0), ANSTOSS, info(p))).toEqual({ due: fristIn(0), capped: false });
    // die nun älteste und die jüngste: Wiedereinschalten + 2 Stunden
    expect(resumeFloor(fristIn(1), ANSTOSS, info(p))).toEqual(karenz(1));
    expect(resumeFloor(fristIn(10), ANSTOSS, info(p))).toEqual(karenz(10));
  });

  it("eine Kurzpause (unter 15 Minuten) belegt keinen der 10 Plätze", () => {
    const kurz = [
      { action: "card_switch.off", at: aus(10) },
      { action: "card_switch.on", at: new Date(aus(10).getTime() + 14 * MIN) },
    ];
    expect(pausesFrom([...ereignisse(10), ...kurz])).toEqual(Array.from({ length: 10 }, (_, i) => pause(i)));
  });
});
