// „Spiel suchen“ als Assistent (docs/ux/umbau-suche-assistent.md, Umbau Teil 3): Schritte, Prüfungen und Texte als EINE Quelle, reine Funktionen ohne React und ohne Datenbank.
// Der Assistent sammelt die Antworten und reicht sie an die bestehenden Server-Aktionen weiter (createRequestAction beim festen Termin, joinQueueAction beim flexiblen
// Weg); der Server prüft dort alles noch einmal. Hier steht nur, was die Oberfläche braucht: welche Schritte es gibt, wann ein Schritt weiter darf, wie die Zusammenfassung lautet.
import { MAX_WINDOWS, MIN_LEAD_MS } from "@/lib/matchmaking";
import type { Fehler, Werte } from "@/lib/assistent";
import { parseBerlinLocal } from "@/lib/time";

export type SucheArt = "fest" | "flexibel";

export const SUCHE_ASSISTENT_ID = "spiel-suchen";

/** Felder je Schritt (alle, die der Schritt je nach Weg anzeigen kann): nur diese landen im Entwurf und werden bei Serverfehlern dem Schritt zugeordnet. */
export const SCHRITT_FELDER = {
  team: ["teamId"],
  art: ["art"],
  wann: ["startsAt", "durationMin", ...Array.from({ length: MAX_WINDOWS }, (_, i) => [`day${i + 1}`, `from${i + 1}`, `to${i + 1}`]).flat()],
  wo: ["city", "strength", "wantMin", "wantMax", "repeatWeeks"],
  sicht: ["visibility", "note"],
} as const;

/** Welche Schritte es gibt: der Teamschritt entfällt bei genau einem Captain-Team (Nur-Mögliches-Regel). */
export function schrittIds(anzahlTeams: number): readonly string[] {
  return [...(anzahlTeams > 1 ? ["team"] : []), "art", "wann", "wo", "sicht", "pruefen"];
}

/** Felder, die der gewählte Weg an die Server-Aktion schickt (alles andere bleibt zu Hause, auch wenn die Person vorher den anderen Weg ausprobiert hat). */
export function felderFuerAktion(art: SucheArt): readonly string[] {
  return art === "fest"
    ? ["teamId", "startsAt", "durationMin", "city", "strength", "repeatWeeks", "visibility", "note"]
    : ["teamId", "city", "durationMin", "wantMin", "wantMax", "note", ...Array.from({ length: MAX_WINDOWS }, (_, i) => [`day${i + 1}`, `from${i + 1}`, `to${i + 1}`]).flat()];
}

export const istArt = (wert: unknown): wert is SucheArt => wert === "fest" || wert === "flexibel";

const leer = (w: Werte, name: string): boolean => !(w[name] ?? "").trim();

export function pruefeTeam(w: Werte, teamIds: readonly string[]): Fehler {
  return teamIds.includes(w.teamId ?? "") ? {} : { teamId: "Bitte wähle das Team, für das du suchst." };
}

export function pruefeArt(w: Werte): Fehler {
  return istArt(w.art) ? {} : { art: "Bitte wähle, ob du einen festen Termin hast oder flexibel bist." };
}

/** Zeit: fester Termin = Anstoß mit dem Mindestvorlauf MIN_LEAD_MS (Regel des Servers); flexibel = Zeitfenster 1 vollständig, jedes weitere ganz oder gar nicht, Von vor Bis. */
export function pruefeWann(w: Werte, jetzt: Date = new Date()): Fehler {
  if (w.art === "fest") {
    if (leer(w, "startsAt")) return { startsAt: "Bitte wähle Tag und Uhrzeit des Anstoßes." };
    const start = parseBerlinLocal(w.startsAt);
    if (!start) return { startsAt: "Bitte gib Tag und Uhrzeit vollständig an." };
    if (start.getTime() < jetzt.getTime() + MIN_LEAD_MS) return { startsAt: `Der Anstoß muss mindestens ${MIN_LEAD_MS / 3_600_000} Stunden im Voraus liegen.` };
    return {};
  }
  const fehler: Record<string, string> = {};
  for (let i = 1; i <= MAX_WINDOWS; i++) {
    const [tag, von, bis] = [w[`day${i}`] ?? "", w[`from${i}`] ?? "", w[`to${i}`] ?? ""].map((x) => x.trim());
    if (i > 1 && !tag && !von && !bis) continue;
    if (!tag) fehler[`day${i}`] = i === 1 ? "Bitte wähle einen Tag." : "Bitte wähle einen Tag oder lass das Zeitfenster leer.";
    if (!von) fehler[`from${i}`] = "Bitte gib an, ab wann ihr könnt.";
    if (!bis) fehler[`to${i}`] = "Bitte gib an, bis wann ihr könnt.";
    if (tag && von && bis) {
      const a = parseBerlinLocal(`${tag}T${von}`);
      const b = parseBerlinLocal(`${tag}T${bis}`);
      if (!a || !b) fehler[`day${i}`] = "Bitte gib Tag und Zeiten vollständig an.";
      else if (b.getTime() <= a.getTime()) fehler[`to${i}`] = "„Bis“ muss nach „Von“ liegen.";
    }
  }
  return fehler;
}

export function pruefeWo(w: Werte): Fehler {
  const fehler: Record<string, string> = {};
  if (leer(w, "city")) fehler.city = "Bitte wähle die Stadt.";
  if (w.art === "flexibel" && w.wantMin && w.wantMax && Number(w.wantMin) > Number(w.wantMax)) fehler.wantMax = "„Bis“ darf nicht unter „von“ liegen.";
  return fehler;
}

export const ART_TEXT: Record<SucheArt, { titel: string; text: string }> = {
  fest: { titel: "Fester Termin", text: "Du legst Tag und Uhrzeit fest. Jedes Team kann das Spiel in der Liste annehmen." },
  flexibel: { titel: "Flexibel", text: "Du nennst Zeitfenster. Das Team, das antritt, einigt sich mit dir in der Lobby auf die Uhrzeit." },
};

export const STAERKE_ERKLAERUNG = "Die Stärke ist die Spielstärke eines Teams von 1 bis 5. „Egal“ heißt: jedes Team passt.";

export type ZusammenfassungZeile = { schritt: string; label: string; wert: string };

const SICHT_TEXT: Record<string, string> = { public: "Alle sehen es in der Liste", private: "Nur wer den Link bekommt" };

/** Die Antworten in Worten, jede mit dem Schritt, in den „Ändern“ springt. `teamName` und `staerke` kommen aus der Oberfläche (Namen, Beschriftungen). */
export function zusammenfassung(w: Werte, teamName: string, staerke: (wert: string) => string, formatiere: (d: Date) => string): ZusammenfassungZeile[] {
  const art: SucheArt = istArt(w.art) ? w.art : "fest";
  const zeilen: ZusammenfassungZeile[] = [
    { schritt: "team", label: "Team", wert: teamName },
    { schritt: "art", label: "Art", wert: ART_TEXT[art].titel },
  ];
  if (art === "fest") {
    const start = parseBerlinLocal(w.startsAt ?? "");
    zeilen.push({ schritt: "wann", label: "Anstoß", wert: `${start ? formatiere(start) : "?"} Uhr, ${w.durationMin || "60"} Minuten` });
  } else {
    for (let i = 1; i <= MAX_WINDOWS; i++) {
      if (!(w[`day${i}`] ?? "").trim()) continue;
      const von = parseBerlinLocal(`${w[`day${i}`]}T${w[`from${i}`]}`);
      zeilen.push({ schritt: "wann", label: `Zeitfenster ${i}`, wert: `${von ? formatiere(von) : w[`day${i}`]} bis ${w[`to${i}`]} Uhr` }); // wie der feste Termin: "Sa., 05.12., 18:00 bis 22:00 Uhr"
    }
    zeilen.push({ schritt: "wann", label: "Dauer", wert: `${w.durationMin || "60"} Minuten` });
  }
  zeilen.push({ schritt: "wo", label: "Stadt", wert: w.city ?? "" });
  if (art === "fest") {
    zeilen.push({ schritt: "wo", label: "Gesuchte Stärke", wert: w.strength ? staerke(w.strength) : "egal" });
    if ((w.repeatWeeks ?? "1") !== "1") zeilen.push({ schritt: "wo", label: "Wiederholen", wert: `${w.repeatWeeks} Wochen hintereinander` });
    zeilen.push({ schritt: "sicht", label: "Sichtbar", wert: SICHT_TEXT[w.visibility ?? "public"] ?? SICHT_TEXT.public });
  } else {
    const von = w.wantMin ? staerke(w.wantMin) : "egal";
    const bis = w.wantMax ? staerke(w.wantMax) : "egal";
    zeilen.push({ schritt: "wo", label: "Gesuchte Stärke", wert: von === "egal" && bis === "egal" ? "egal" : `von ${von} bis ${bis}` });
    zeilen.push({ schritt: "sicht", label: "Sichtbar", wert: SICHT_TEXT.public }); // ein flexibles Angebot steht immer in der Liste
  }
  if ((w.note ?? "").trim()) zeilen.push({ schritt: "sicht", label: "Hinweis", wert: w.note.trim() });
  return zeilen;
}
