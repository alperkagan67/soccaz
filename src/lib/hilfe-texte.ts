// Texte der Hilfe in Deutsch und Englisch (docs/ux/hilfe-de-en.md, Option B). Eine Quelle je Sprache, gleiche Struktur; der Typ erzwingt die Form, tests/unit/hilfe-texte.test.ts die Parität
// (gleiche Fragen in gleicher Reihenfolge, gleiche Bereiche, gleiche Zahl der Absätze, gleiche Linkziele und Hervorhebungen, dieselben Platzhalter).
// Auszeichnung: **fett** und [Text](/pfad), nur interne Pfade (src/lib/hilfe-auszeichnung.ts). Platzhalter: {p60}, {p90}, {anteil12} (Beträge), {hinweis} (Satz "Teilnahmegebühr außerhalb von Socaz"),
// {gast} (was Gäste auf einem gast-sichtbaren Profil sehen), {anmeldeweg} (Google bzw. Google oder Apple, je nach Schalter der Apple-Anmeldung). Absätze mit `{ an, aus }` unterscheiden den Modus "Zahlungen AUS".
// Englische Wortwahl (Entscheid t2q): Captain, waiting area (Wartebereich), find a game (Spiel suchen), offer a game (Spiel anbieten), open games (Offene Spiele), venue selection (Hallenwahl), remove venue (Halle streichen);
// Einspringer = "substitute player", mit Erklärung im Text.
import { RUECKBUCHUNG_ZUSATZ_DE, RUECKBUCHUNG_ZUSATZ_EN } from "@/lib/rueckbuchung-zusatz";
import { GAST_SICHT_TEXT } from "./profil-gast";
import type { HilfeBereich } from "./hilfe-sichtbar";
import { ZAHLUNGEN_AUS_HINWEIS } from "./zahlungen-aus";
import { FIX_DEADLINE_HOURS } from "./deadlines";
import { CONFIRM_WINDOW_HOURS } from "./result-rules";

export type Variante = string | { an: string; aus: string };
export type Absatz = { text: Variante; klein?: boolean };
export type Frage = {
  id: string;
  bereich: HilfeBereich;
  q: string;
  absaetze?: Absatz[];
  /** Aufzählung statt Absätzen; `geordnet` = nummeriert. */
  liste?: string[];
  geordnet?: boolean;
};
export type Gruppe = { id: string; titel: string; anker?: string; /** nur in diesem Modus sichtbar (Zahlungen AN/AUS) */ nur?: "an" | "aus"; fragen: Frage[] };
export type HilfeTexte = { titel: string; einleitung: string; gruppen: Gruppe[]; /** Platzhalter {gast}: was Gäste bei einem gast-sichtbaren Profil sehen */ gastSicht: string; /** Platzhalter {hinweis}: Satz zur Teilnahmegebühr bei Zahlungen AUS */ hinweis: string; /** Platzhalter {anmeldeweg}: Anmeldewege ohne bzw. mit eingeschalteter Apple-Anmeldung (Schalter wie /anmelden und die Datenschutzerklärung) */ anmeldeweg: { ohneApple: string; mitApple: string } };

const p = (text: Variante, klein = false): Absatz => ({ text, ...(klein ? { klein } : {}) });

export const HILFE_DE: HilfeTexte = {
  titel: "Hilfe und Fragen",
  einleitung: "Alles in einfachen Worten. Fehlt etwas? Schreib uns über die [Kontaktseite](/kontakt).",
  gastSicht: GAST_SICHT_TEXT, // EINE Quelle (src/lib/profil-gast.ts), dieselbe wie in den Einstellungen
  hinweis: ZAHLUNGEN_AUS_HINWEIS, // EINE Quelle (src/lib/zahlungen-aus.ts)
  anmeldeweg: { ohneApple: "Google", mitApple: "Google oder Apple" },
  gruppen: [
    {
      id: "anfang",
      titel: "Der Anfang",
      fragen: [
        { id: "wasIstSocaz", bereich: "offen", q: "Was ist Socaz?", absaetze: [p("Eine Plattform für Hallenfußball unter Hobbyspielern in NRW. Du gründest ein Team, wir helfen dir, einen Gegner mit passender Stärke zu finden, und danach zählen wir Tore, Siege und Rangliste.")] },
        {
          id: "halleAnmelden",
          bereich: "/halle/anfragen",
          q: "Ich betreibe eine Halle. Wie melde ich sie an?",
          absaetze: [
            p("Unter [Halle anmelden](/halle/anfragen) trägst du in wenigen Schritten deine Angaben, die Öffnungszeiten und die Preise ein. Wir prüfen die Anfrage und schalten die Halle frei; bis dahin ist sie nicht sichtbar und nicht buchbar."),
            p("Danach pflegst du unter „Meine Halle“ die Öffnungszeiten und Sperrzeiten und beantwortest Anfragen."),
          ],
        },
        { id: "anfangen", bereich: "offen", q: "Wie fange ich an?", geordnet: true, liste: ["Mit {anmeldeweg} anmelden (kein Passwort).", "Stadt, Position und Geburtsdatum angeben. Du musst mindestens 16 sein.", "Ein Team gründen **oder** den Einladungslink eines Teams öffnen."] },
        { id: "einladen", bereich: "offen", q: "Wie lade ich meine Mitspieler ein?", absaetze: [p("Auf eurer Teamseite erstellst du als Captain einen Einladungslink und schickst ihn per WhatsApp. Der Link gilt 7 Tage. Ist er in falsche Hände geraten, kannst du alle Links widerrufen.")] },
      ],
    },
    {
      id: "spiel",
      titel: "Ein Spiel ausmachen",
      fragen: [
        {
          id: "gegnerFinden",
          bereich: "/matchmaking",
          q: "Wie finde ich einen Gegner?",
          absaetze: [
            p("**Spiel anbieten:** Der Captain gibt Stadt, Dauer sowie Tag und Zeitraum an. Das Spiel steht dann für alle sichtbar unter „Offene Spiele“. Ein anderes Team tritt an, danach einigen sich die Captains auf die Uhrzeit."),
            p("**Spielsuche:** Du legst selbst ein Spiel mit festem Termin an. Andere Teams sehen es und nehmen es an. Oder du forderst ein bestimmtes Team direkt heraus."),
          ],
        },
        { id: "werSucht", bereich: "/suche", q: "Wo sehe ich, wer gerade einen Gegner sucht?", absaetze: [p("Unter „Offene Spiele“ (oben) steht die Liste aller offenen Spiele: Team, Stadt, Dauer, Elo und Spielstärke, Spielerzahl, gesuchte Stärke des Gegners, Zeitfenster und Hinweis. Passt eine Suche, nimmst du sie mit einem Klick an. Ihr legt euch dann auf die Zeitfenster dieser Suche fest, danach folgt die Hallenwahl.")] },
        {
          id: "terminOrt",
          bereich: "/lobby",
          q: "Wer legt Termin und Ort fest?",
          absaetze: [
            p("**1. Termin:** Zuerst einigt ihr euch auf Tag und Uhrzeit. Wir machen Vorschläge aus euren Zeitfenstern, ihr könnt eigene hinzufügen. Stimmen beide Teams für denselben, steht der Termin. Einigt ihr euch nicht rechtzeitig, wird das Spiel abgesagt."),
            p("**2. Hallen-Anfrage:** Dann fragen wir bis zu 7 Hallen an (zuerst aus eurer Stadt, dann die nächstgelegenen in NRW). Partnerhallen bestätigen, ob sie zu diesem Termin frei sind. Ist eine Halle belegt, scheidet sie aus. Ist keine frei, wählt ihr einen neuen Termin."),
            p("**3. Hallenwahl:** Ein Münzwurf entscheidet, wer anfängt. Abwechselnd streicht jedes Team eine Halle, die es nicht spielen will. Die letzte übrige Halle wird gespielt. Pro Zug habt ihr 2 Stunden, danach streicht das System zufällig für euch."),
            p("Die Hallenliste stammt zunächst aus OpenStreetMap und ist nicht geprüft: Ob eine Halle frei und buchbar ist und was sie kostet, bestätigt die Buchung. Fehlt eine Halle, schreib uns über die Kontaktseite.", true),
          ],
        },
        {
          id: "lobby",
          bereich: "/lobby",
          q: "Was ist die Lobby?",
          absaetze: [
            p({
              an: "Die Seite zu eurem Spiel. Dort trägt sich jeder Spieler ein und klickt „Bereit“. Fünf Spieler pro Team plus ein Ersatz. Sind in beiden Teams genug Spieler bereit, ist das Spiel angesetzt und die Halle wird gebucht. Der Preis steht fest, sobald beide Captains bestätigt haben. Klappt das nicht, sagen wir es rechtzeitig vor dem Anstoß automatisch ab und es wird nichts berechnet.",
              aus: "Die Seite zu eurem Spiel. Dort trägt sich jeder Spieler ein und klickt „Bereit“. Fünf Spieler pro Team plus ein Ersatz. Sind in beiden Teams genug Spieler bereit, ist das Spiel angesetzt und die Halle wird gebucht. Klappt das nicht, sagen wir es rechtzeitig vor dem Anstoß automatisch ab.",
            }),
          ],
        },
        { id: "jemandFehlt", bereich: "/mitspieler", q: "Was ist, wenn bei uns jemand fehlt?", absaetze: [p("Ist die Lobby öffentlich, können sich fremde Spieler als Einspringer eintragen. Sie werden Spieler des Teams, in dem noch ein Platz frei ist. Geht das nicht (zum Beispiel weil das Spiel schon feststeht), kommen sie in den Wartebereich und ein Captain weist sie dem Team zu. Der Wartebereich gilt nur bis zur Abrechnung. Danach steht das Feld fest, und es rückt niemand mehr nach. Auf der Seite „Mitspieler gesucht“ tragen sich Spieler für einen Tag ein, die Lust auf ein Spiel haben.")] },
        { id: "wartebereich", bereich: "/lobby", q: "Ich stehe im Wartebereich. Wie geht es weiter?", absaetze: [p("Ein Captain kann dich einem Team zuweisen. Bis das Feld feststeht, kannst du dich abmelden. Steht das Feld fest, bekommst du Bescheid, und es rückt niemand mehr nach.")] },
        { id: "einspringen", bereich: "/lobby", q: "Ich springe für ein Team ein. Was passiert?", absaetze: [p("Du wirst Spieler des Teams und siehst, was die Spieler des Teams sehen. Die anderen Spieler sehen dich auch. Der Captain kann dich später wieder aus dem Team nehmen, du kannst auch selbst gehen. Ein Team hat höchstens 20 Spieler, und du kannst nicht beliebig oft einspringen.")] },
        { id: "privatspiel", bereich: "/lobby", q: "Wie funktioniert ein Privatspiel?", absaetze: [p("Ein Privatspiel läuft zwischen zwei Teams und ist nicht öffentlich. Der Captain legt es für sein vollständiges Team an (mindestens 4 Spieler, bei kleineren Formaten weniger) und schickt den Einladungslink an den Captain des anderen Teams. Der nimmt das Spiel mit seinem Team an. Danach tragen sich die Spieler beider Teams in der Lobby ein.")] },
        { id: "ergebnis", bereich: "offen", q: "Wie wird das Ergebnis eingetragen?", absaetze: [p(`Ein Captain erfasst Tore und Karten direkt am Spielfeldrand auf dem Handy. Der Captain des Gegners bestätigt das Ergebnis. Widerspricht er, entscheidet die Plattform. Kommt keine Antwort, gilt das Ergebnis nach ${CONFIRM_WINDOW_HOURS} Stunden.`)] },
      ],
    },
    {
      id: "gebuehrAus",
      anker: "geld",
      nur: "aus",
      titel: "Teilnahme und Gebühr",
      fragen: [{ id: "kostetTeilnahme", bereich: "offen", q: "Was kostet die Teilnahme?", absaetze: [p("Die Anmeldung und alle Funktionen von Socaz sind kostenlos. {hinweis}")] }],
    },
    {
      id: "geld",
      anker: "geld",
      nur: "an",
      titel: "Geld und Zahlung",
      fragen: [
        { id: "kostet", bereich: "offen", q: "Was kostet das?", absaetze: [p("Die Anmeldung und alle Funktionen sind kostenlos. Bezahlt wird nur die Halle: **{p60}** für 60 Minuten, **{p90}** für 90 Minuten. Der Preis wird durch alle zahlenden Spieler geteilt.")] },
        { id: "anteil", bereich: "offen", q: "Wie viel zahle ich genau?", absaetze: [p("Dein Anteil ist der Hallenpreis geteilt durch die Zahl der zahlenden Spieler. Du machst dich bereit; abgerechnet wird erst zur Frist. Je mehr mitspielen, desto weniger zahlt jeder. Bei 12 Spielern sind es {anteil12}.")] },
        { id: "bezahlen", bereich: "offen", q: "Wie bezahle ich?", absaetze: [p("Dein Anteil wird zur Frist abgerechnet, vorher wird nichts berechnet. Wie du bezahlst, siehst du in der Lobby. Einen Beleg als PDF bekommst du automatisch.")] },
        { id: "rueckerstattung", bereich: "offen", q: "Wann bekomme ich mein Geld zurück?", liste: [`Bis ${FIX_DEADLINE_HOURS} Stunden vor Anstoß abmelden: Es wird nichts berechnet.`, "Spiel abgesagt oder zu wenige Spieler: Ein bereits gezahlter Betrag wird erstattet, auf dem Zahlungsweg, den du genutzt hast.", "Eine Zahlung klappt nicht: Du hast 2 Stunden zum Nachzahlen. Klappt auch das nicht, wird das Spiel abgesagt, und alle bekommen ihr Geld zurück.", RUECKBUCHUNG_ZUSATZ_DE] },
      ],
    },
    {
      id: "staerke",
      titel: "Spielstärke und Ranglisten",
      fragen: [
        { id: "elo", bereich: "offen", q: "Was ist Elo?", absaetze: [p("Eine Zahl für die Spielstärke. Gewinnst du gegen ein stärkeres Team, steigt sie stark, gegen ein schwächeres nur wenig. Neue Teams starten mit einem Wert aus ihrer Selbsteinschätzung (1 bis 5). Auch Spieler haben eine eigene Zahl.")] },
        { id: "abzeichen", bereich: "offen", q: "Was bedeuten die Abzeichen und „Spieler des Spiels“?", absaetze: [p("Abzeichen gibt es für Meilensteine wie das erste Tor oder einen Hattrick. Nach dem Spiel stimmen die Mitspieler 24 Stunden lang ab, wer Spieler des Spiels war.")] },
        { id: "zuverlaessigkeit", bereich: "offen", q: "Was ist die Zuverlässigkeit?", absaetze: [p("Ein privater Wert aus Teilnahme, Nichterscheinen und späten Abmeldungen. Nur du, deine Captains und die Plattform sehen ihn.")] },
        { id: "turniere", bereich: "/turniere", q: "Wie laufen Turniere?", absaetze: [p({ an: "Turniere legen Veranstalter an. Sie laufen im K.-o.-System: Wer ein Spiel verliert, scheidet aus. Die Auslosung macht die Plattform.", aus: "Turniere legen Veranstalter an. Sie laufen im K.-o.-System: Wer ein Spiel verliert, scheidet aus. Die Auslosung macht die Plattform. {hinweis}" })] },
        { id: "ligen", bereich: "/ligen", q: "Was sind Ligen, der Profi-Tag und die Stadt-Challenge?", absaetze: [p("**Ligen:** Alle Spiele zwischen den Teams einer Liga zählen automatisch für die Tabelle. **Profi-Tag:** Ein Profi-Team spielt gegen ausgeloste Amateur-Teams. **Stadt-Challenge:** Welche Stadt gewinnt im Monat mehr Spiele gegen andere Städte?")] },
        { id: "privatesTurnier", bereich: "/turniere", q: "Wie komme ich in ein privates Turnier?", absaetze: [p("Ein privates Turnier erreichst du nur über den Einladungslink des Veranstalters; ohne gültigen Link siehst du nichts davon. Die Links zu einzelnen Spielen kannst du weitergeben.")] },
      ],
    },
    {
      id: "konto",
      titel: "Konto und Daten",
      fragen: [
        { id: "profil", bereich: "offen", q: "Wer sieht mein Profil?", absaetze: [p("Ein neues Profil ist zuerst privat: Beim Einrichten wählst du selbst, wer es sehen darf. Dein Name steht in Teams, Lobbys und Ergebnissen immer, bei einem privaten Profil ohne Link zu deinem Profil. Gibst du das Profil für angemeldete Mitglieder frei, sehen sie Stadt, Position, Statistik, Abzeichen und Teams. Gäste, also Besucher ohne Anmeldung, sehen dein Profil nur, wenn du es ab 18 dafür ausdrücklich erlaubst. Dann sehen sie: {gast}. In den Einstellungen änderst du das jederzeit, auch „In Ranglisten anzeigen“ (Spieler- und Ranglisten der Plattform); unter 18 ist das beim Einrichten aus. Profile, die schon vorher angelegt waren, behalten ihre bisherige Einstellung. Auf deinem Profil sehen Gäste keine kommenden Spiele und keine Ergebnisse. Dein Geburtsdatum und deine E-Mail sehen andere Spieler nicht.")] },
        { id: "kontoLoeschen", bereich: "offen", q: "Wie lösche ich mein Konto?", absaetze: [p({ an: "In den Einstellungen unter „Konto löschen“. Vorher darf keine Zahlung offen sein und ein Restbetrag muss über den Support geklärt sein, du darfst in keinem kommenden Spiel stehen und kein Team allein verwalten. Alle deine Daten kannst du vorher unter „Meine Daten“ herunterladen.", aus: "In den Einstellungen unter „Konto löschen“. Du darfst dafür in keinem kommenden Spiel stehen und kein Team allein verwalten. Alle deine Daten kannst du vorher unter „Meine Daten“ herunterladen." })] },
        { id: "hilfeFrage", bereich: "offen", q: "Es funktioniert etwas nicht. Wen frage ich?", absaetze: [p("Schreib uns über die [Kontaktseite](/kontakt).")] },
      ],
    },
  ],
};

export const HILFE_EN: HilfeTexte = {
  titel: "Help and questions",
  einleitung: "Everything in plain words. Something missing? Write to us on the [contact page](/kontakt).",
  gastSicht: "name, profile picture, city, position, statistics (games, wins, draws, losses, goals, rank in the city), skill level (Elo), badges (including the pro badge) and teams", // gleiche Aufzählung wie GAST_SICHT_TEXT (Test)
  anmeldeweg: { ohneApple: "Google", mitApple: "Google or Apple" },
  hinweis: "The organizer settles the participation fee outside of Socaz.", // gleicher Satz wie ZAHLUNGEN_AUS_HINWEIS (Test: gleiche Zahl Teile)
  gruppen: [
    {
      id: "anfang",
      titel: "Getting started",
      fragen: [
        { id: "wasIstSocaz", bereich: "offen", q: "What is Socaz?", absaetze: [p("A platform for indoor football among amateur players in North Rhine-Westphalia. You start a team, we help you find an opponent of a similar level, and afterwards we keep track of goals, wins and the ranking.")] },
        {
          id: "halleAnmelden",
          bereich: "/halle/anfragen",
          q: "I run a venue. How do I register it?",
          absaetze: [
            p("Under [Register a venue](/halle/anfragen) you enter your details, the opening hours and the prices in a few steps. We check the request and approve the venue; until then it is neither visible nor bookable."),
            p("After that, under “My venue” you maintain the opening hours and blocked times and answer requests."),
          ],
        },
        { id: "anfangen", bereich: "offen", q: "How do I get started?", geordnet: true, liste: ["Sign in with {anmeldeweg} (no password).", "Enter your city, position and date of birth. You must be at least 16.", "Start a team **or** open a team’s invitation link."] },
        { id: "einladen", bereich: "offen", q: "How do I invite my teammates?", absaetze: [p("On your team page, as Captain, you create an invitation link and send it by WhatsApp. The link is valid for 7 days. If it ended up in the wrong hands, you can revoke all links.")] },
      ],
    },
    {
      id: "spiel",
      titel: "Arranging a game",
      fragen: [
        {
          id: "gegnerFinden",
          bereich: "/matchmaking",
          q: "How do I find an opponent?",
          absaetze: [
            p("**Offer a game:** The Captain gives the city, the duration, and the day and time window. The game then appears for everyone under “Open games”. Another team joins, then the Captains agree on the time."),
            p("**Find a game:** You create a game with a fixed date yourself. Other teams see it and accept it. Or you challenge a specific team directly."),
          ],
        },
        { id: "werSucht", bereich: "/suche", q: "Where can I see who is looking for an opponent right now?", absaetze: [p("Under “Open games” (above) you find the list of all open games: team, city, duration, Elo and skill level, number of players, the level they want in an opponent, time windows and a note. If a search fits, you accept it with one click. You are then committed to the time windows of that search, and venue selection follows.")] },
        {
          id: "terminOrt",
          bereich: "/lobby",
          q: "Who decides the date and the venue?",
          absaetze: [
            p("**1. Date:** First you agree on a day and time. We suggest options from your time windows, and you can add your own. If both teams pick the same one, the date is set. If you do not agree in time, the game is cancelled."),
            p("**2. Venue request:** Then we contact up to 7 venues (first from your city, then the nearest in NRW). Partner venues confirm whether they are free at that time. If a venue is taken, it drops out. If none is free, you choose a new date."),
            p("**3. Venue selection:** A coin toss decides who starts. Taking turns, each team removes a venue it does not want to play at. You play at the last venue remaining. You have 2 hours per turn; after that the system removes one at random for you."),
            p("The venue list initially comes from OpenStreetMap and is not verified: whether a venue is free and bookable and what it costs is confirmed by the booking. If a venue is missing, write to us on the contact page.", true),
          ],
        },
        {
          id: "lobby",
          bereich: "/lobby",
          q: "What is the lobby?",
          absaetze: [
            p({
              an: "The page for your game. Every player signs up there and taps “Ready”. Five players per team plus one reserve. Once enough players are ready in both teams, the game is set and the venue is booked. The price is fixed as soon as both Captains have confirmed. If that does not work out, we cancel automatically in good time before kick-off and nothing is charged.",
              aus: "The page for your game. Every player signs up there and taps “Ready”. Five players per team plus one reserve. Once enough players are ready in both teams, the game is set and the venue is booked. If that does not work out, we cancel automatically in good time before kick-off.",
            }),
          ],
        },
        { id: "jemandFehlt", bereich: "/mitspieler", q: "What if someone is missing from our team?", absaetze: [p("If the lobby is public, other players can sign up as substitute players (players who jump in for a team). They become a player of the team that still has a free place. If that is not possible (for example because the game is already fixed), they go on the waiting area and a Captain assigns them to the team. The waiting area only applies until the game is settled. After that the field is fixed and nobody moves up. On the page “Players wanted” players who are up for a game sign up for one day.")] },
        { id: "wartebereich", bereich: "/lobby", q: "I am in the waiting area. What happens next?", absaetze: [p("A Captain can assign you to a team. You can withdraw until the field is fixed. Once it is fixed you are notified, and nobody moves up.")] },
        { id: "einspringen", bereich: "/lobby", q: "I am jumping in for a team. What happens?", absaetze: [p("You become a player of the team and see what the team's players see. The other players see you as well. The Captain can remove you from the team later, and you can leave yourself. A team has at most 20 players, and you cannot jump in as often as you like.")] },
        { id: "privatspiel", bereich: "/lobby", q: "How does a private game work?", absaetze: [p("A private game is played between two teams and is not public. The Captain creates it for their complete team (at least 4 players, fewer for smaller formats) and sends the invitation link to the Captain of the other team. That Captain accepts the game with their team. After that, the players of both teams sign up in the lobby.")] },
        { id: "ergebnis", bereich: "offen", q: "How is the result entered?", absaetze: [p(`A Captain records goals and cards right at the pitch side on their phone. The opposing Captain confirms the result. If they disagree, the platform decides. If there is no answer, the result stands after ${CONFIRM_WINDOW_HOURS} hours.`)] },
      ],
    },
    {
      id: "gebuehrAus",
      anker: "geld",
      nur: "aus",
      titel: "Participation and fees",
      fragen: [{ id: "kostetTeilnahme", bereich: "offen", q: "What does participation cost?", absaetze: [p("Signing up and all features of Socaz are free of charge. {hinweis}")] }],
    },
    {
      id: "geld",
      anker: "geld",
      nur: "an",
      titel: "Money and payment",
      fragen: [
        { id: "kostet", bereich: "offen", q: "What does it cost?", absaetze: [p("Signing up and all features are free of charge. Only the venue is paid for: **{p60}** for 60 minutes, **{p90}** for 90 minutes. The price is split among all paying players.")] },
        { id: "anteil", bereich: "offen", q: "How much exactly do I pay?", absaetze: [p("Your share is the venue price divided by the number of paying players. You mark yourself as ready; you are only charged at the deadline. The more players join, the less each one pays. With 12 players it is {anteil12}.")] },
        { id: "bezahlen", bereich: "offen", q: "How do I pay?", absaetze: [p("Your share is charged at the deadline; nothing is charged before. You see how you pay in the lobby. You automatically receive a receipt as a PDF.")] },
        { id: "rueckerstattung", bereich: "offen", q: "When do I get my money back?", liste: [`Withdraw from the game up to ${FIX_DEADLINE_HOURS} hours before kick-off: nothing is charged.`, "Game cancelled or too few players: anything you have already paid is refunded to the payment method you used.", "A payment fails: you have 2 hours to pay again. If that does not work either, the game is cancelled and everyone is refunded.", RUECKBUCHUNG_ZUSATZ_EN] },
      ],
    },
    {
      id: "staerke",
      titel: "Skill level and rankings",
      fragen: [
        { id: "elo", bereich: "offen", q: "What is Elo?", absaetze: [p("A number for skill level. If you beat a stronger team, it rises a lot, against a weaker team only a little. New teams start with a value from their own estimate (1 to 5). Players have a number of their own as well.")] },
        { id: "abzeichen", bereich: "offen", q: "What do the badges and “Player of the game” mean?", absaetze: [p("Badges are awarded for milestones such as a first goal or a hat-trick. After the game, your teammates vote for 24 hours on who was player of the game.")] },
        { id: "zuverlaessigkeit", bereich: "offen", q: "What is reliability?", absaetze: [p("A private value based on attendance, no-shows and late cancellations. Only you, your Captains and the platform can see it.")] },
        { id: "turniere", bereich: "/turniere", q: "How do tournaments work?", absaetze: [p({ an: "Tournaments are created by organizers. They are played as a knockout: whoever loses a game is out. The platform does the draw.", aus: "Tournaments are created by organizers. They are played as a knockout: whoever loses a game is out. The platform does the draw. {hinweis}" })] },
        { id: "ligen", bereich: "/ligen", q: "What are leagues, the pro day and the city challenge?", absaetze: [p("**Leagues:** All games between the teams of a league count automatically towards the table. **Pro day:** A pro team plays against randomly drawn amateur teams. **City challenge:** Which city wins more games against other cities each month?")] },
        { id: "privatesTurnier", bereich: "/turniere", q: "How do I get into a private tournament?", absaetze: [p("You can only reach a private tournament through the organizer’s invitation link; without a valid link you see nothing of it. You may pass on the links to individual games.")] },
      ],
    },
    {
      id: "konto",
      titel: "Account and data",
      fragen: [
        { id: "profil", bereich: "offen", q: "Who can see my profile?", absaetze: [p("A new profile starts out private: when you set up your account you choose who may see it. Your name always appears in teams, lobbies and results, without a link to your profile if it is private. If you share the profile with signed-in members, they see your city, position, statistics, badges and teams. Guests, that is visitors who are not signed in, only see your profile if you are 18 or older and explicitly allow it. Then they see: {gast}. You can change this at any time in the settings, including “Show in rankings” (the platform-wide player and ranking lists); for under-18s it is off when they set up. Profiles that already existed keep their previous setting. On your profile guests see no upcoming games and no results. Other players cannot see your date of birth or your email address.")] },
        { id: "kontoLoeschen", bereich: "offen", q: "How do I delete my account?", absaetze: [p({ an: "In the settings under “Delete account”. Beforehand no payment may be open and any remaining balance must be settled with support; you must not be in any upcoming game and must not be the only admin of a team. You can download all your data beforehand under “My data”.", aus: "In the settings under “Delete account”. For this you must not be in any upcoming game and must not be the only admin of a team. You can download all your data beforehand under “My data”." })] },
        { id: "hilfeFrage", bereich: "offen", q: "Something is not working. Who can I ask?", absaetze: [p("Write to us on the [contact page](/kontakt).")] },
      ],
    },
  ],
};

export const hilfeTexte = (locale: "de" | "en"): HilfeTexte => (locale === "en" ? HILFE_EN : HILFE_DE);
