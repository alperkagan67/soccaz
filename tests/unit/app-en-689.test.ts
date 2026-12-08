import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGES, type MessageKey } from "@/lib/i18n";
import { turnierStatusSchluessel } from "@/app/app/turnier-status";
import { festerText } from "./fester-text";

// Backlog 689a: /app (Meine Spiele, Look AUS und AN, Turnier-Variante) steht in der gewählten Sprache; Deutsch bleibt wortgleich.
// Nicht Teil (Backlog 689b): my-games.ts (Stand-Zeilen, Badge- und Gruppenwörter), Challenges, Phase in mygame.ts, profilMeta.
const DE_ALT: Record<string, string> = {
  "app.greeting": "Hey {name}",
  "app.also": "Außerdem: {line}",
  "app.lobbyClosed": "Lobby geschlossen. Euer Team sucht keinen Gegner mehr.",
  "app.chargeFailed.title": "Abbuchung fehlgeschlagen",
  "app.chargeFailed.reason": "Für dein Spiel #{number}{more} konnte deine Karte nicht belastet werden: ändere die Karte oder gib die Zahlung bei deiner Bank frei.",
  "app.chargeFailed.more": " und {n} weitere",
  "app.chargeFailed.action": "Karte in der Lobby ändern",
  "app.firstSteps.title": "So startest du",
  "app.firstSteps.intro": "Spiele und Turniere gibt es mit einem Team.",
  "app.firstSteps.s1": "1. Team gründen",
  "app.firstSteps.s1rest": " oder den Einladungslink deines Teams öffnen.",
  "app.firstSteps.s2": "2. Mitspieler einladen",
  "app.firstSteps.s2rest": " (Link per WhatsApp).",
  "app.firstSteps.s3": "3. {action}",
  "app.firstSteps.s3rest": " und auf ein Team warten, das antritt.",
  "app.howItWorks": "Wie funktioniert das?",
  "app.look.intro": "Spiele und Turniere gibt es mit einem Team. Such dir einen Weg aus.",
  "app.look.createText1": "Du gründest das Team und lädst deine Mitspieler per Link ein.",
  "app.look.createText2": "Danach legst du Spiele an oder meldest das Team zu Turnieren an.",
  "app.look.createTextTurnier": "Danach meldest du das Team zu einem Turnier an.",
  "app.inviteHave": "Ich habe einen Einladungslink",
  "app.myTeams": "Meine Teams",
  "app.myTournaments": "Meine Turniere",
  "app.openGames": "Offene Spiele deiner Teams",
  "app.openLobbies": "Offene Lobbys deiner Teams",
  "app.lobbyOpenText": "Eure Lobby ist offen und wartet auf einen Gegner",
  "app.badgeOpen": "Offen",
  "app.noGames": "Noch keine Spiele",
  "app.noGames.reasonPage": "Such einen Gegner oder nimm eine Anfrage an.",
  "app.noGames.reasonLook": "Sobald ihr ein Spiel habt, steht es hier.",
  "app.versus": "gegen",
  "app.matchMeta": "{when} Uhr · {min} Min",
  "app.noTeam": "Du bist noch in keinem Team. Gründe eins oder öffne einen Einladungslink, den dir dein Captain schickt.",
  "app.role.captain": "Captain",
  "app.role.player": "Spieler",
  "app.quick.label": "Schnellzugriff",
  "app.quick.profile": "Mein Profil",
  "app.quick.ranking": "Rangliste",
  "app.quick.settings": "Einstellungen",
  "app.quick.help": "Hilfe",
  "app.organizerSuffix": " · Du veranstaltest",
  "app.toTournaments": "Zu den Turnieren",
  "app.turnierStand.none": "Du bist noch in keinem Turnier.",
  "app.turnierStand.one": "Du bist in {n} laufenden oder kommenden Turnier.",
  "app.turnierStand.many": "Du bist in {n} laufenden oder kommenden Turnieren.",
  "app.turnierStand.done": "Deine Turniere sind beendet.",
  "app.turnierEmpty": "Noch kein Turnier. Auf der Turnierseite meldet der Captain sein Team an, danach trittst du dem Kader bei.",
  "app.invite.label": "Einladungslink einfügen",
  "app.invite.hint": "Den Link schickt dir dein Captain, zum Beispiel per WhatsApp.",
  "app.invite.error": "Das ist kein Einladungslink dieser Seite. Füge den ganzen Link ein, so wie du ihn bekommen hast.",
  "app.invite.go": "Zur Einladung"
};
// Schlüssel, deren Text in beiden Sprachen gleich ist (Name, Platzhalter allein)
const GLEICH_ERLAUBT = new Set(["app.greeting", "app.role.captain", "app.firstSteps.s3"]);
const lies = (p: string) => readFileSync(p, "utf8");
const DATEIEN = ["src/app/app/page.tsx", "src/app/app/MeineSpieleLook.tsx", "src/app/app/TurnierDashboard.tsx", "src/app/app/TurnierDashboardLook.tsx", "src/app/app/EinladungslinkFeld.tsx"];

describe("Schlüssel app.*", () => {
  it("Deutsch ist wortgleich zu vorher, Englisch ist da, ohne Umlaut und mit denselben Platzhaltern", () => {
    const vars = (s: string) => s.split("{").slice(1).map((x) => x.split("}")[0]).sort();
    for (const [k, alt] of Object.entries(DE_ALT)) {
      const de = MESSAGES.de[k as MessageKey];
      const en = MESSAGES.en[k as MessageKey];
      expect(de, k).toBe(alt);
      expect(en?.trim().length, k).toBeGreaterThan(0);
      expect(en, k).not.toMatch(/[äöüß]/);
      if (!GLEICH_ERLAUBT.has(k)) expect(en, `${k}: Englisch ist noch der deutsche Text`).not.toBe(de);
      expect(vars(en), k).toEqual(vars(de));
    }
  });
});

describe("Zustandswort des Turniers", () => {
  it("Zahlungen AUS: Bereit melden statt Zahlung läuft; sonst je Status das Wort der Turnierliste", () => {
    expect(MESSAGES.de[turnierStatusSchluessel("payment", true)]).toBe("Bereit melden");
    expect(MESSAGES.de[turnierStatusSchluessel("payment", false)]).toBe("Zahlung läuft");
    expect(MESSAGES.de[turnierStatusSchluessel("registration", true)]).toBe("Anmeldung läuft");
    expect(MESSAGES.de[turnierStatusSchluessel("running", false)]).toBe("Läuft");
    expect(MESSAGES.de[turnierStatusSchluessel("finished", false)]).toBe("Beendet");
    expect(MESSAGES.de[turnierStatusSchluessel("cancelled", false)]).toBe("Abgesagt");
    expect(MESSAGES.en[turnierStatusSchluessel("payment", true)]).toBe("Ready to confirm");
  });
});

describe("kein fester deutscher Text mehr in den /app-Dateien (Parser)", () => {
  for (const datei of DATEIEN) it(datei, () => expect(festerText(lies(datei))).toEqual([]));
  it("die Seite setzt den Titel über getT (nicht fest)", () => {
    const page = lies("src/app/app/page.tsx");
    expect(page).not.toContain("export const metadata");
    const i = page.indexOf("export async function generateMetadata");
    expect(i, "generateMetadata fehlt").toBeGreaterThan(-1);
    expect(page.slice(i, i + 200)).toContain("getT()");
  });
});
