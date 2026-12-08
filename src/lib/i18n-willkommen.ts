// Willkommen auf Englisch (Backlog 724b). Schlüssel ist der deutsche Wortlaut: Deutsch bleibt dort, wo es steht, und unverändert; ohne Eintrag erscheint der deutsche Text.
import { translate, type Locale } from "@/lib/i18n";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";

const EN: Record<string, string> = {
  "Willkommen": "Welcome",
  "Willkommen bei Socaz": "Welcome to Socaz",
  "Noch ein paar Angaben, dann kannst du loslegen.": "A few more details and you are ready to go.",
  "Willkommen bei Socaz! Du wirst weitergeleitet.": "Welcome to Socaz! You are being redirected.",
  "Du": "You",
  "Wie sollen wir dich nennen, und wo spielst du?": "What should we call you, and where do you play?",
  "Danach geht es zurück zum Turnier.": "After this you go back to the tournament.",
  "Anzeigename": "Display name",
  "Stadt": "City",
  "Pflichtfeld": "Required",
  "Bitte wählen": "Please choose",
  "Alter": "Age",
  "Socaz ist ab 16.": "Socaz is for ages 16 and up.",
  "Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990. Das Datum wird nur zur Prüfung verwendet und nicht gespeichert. Lädst du die Seite neu, fängst du von vorn an.":
    "Format: day.month.year, for example 15.03.1990. The date is only used for the check and is not stored. If you reload the page, you start over.",
  "Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen.": "Socaz is for ages 16 and up. With this date you cannot create an account. Please check that day, month and year are correct.",
  "Geburtsdatum": "Date of birth",
  "Geburtsdatum, Tag": "Date of birth, day",
  "Tag": "Day",
  "Monat": "Month",
  "Jahr": "Year",
  "TT": "DD",
  "JJJJ": "YYYY",
  "Geboren am {datum}": "Born on {datum}",
  "Dein Start": "Your start",
  "Auf welcher Position spielst du am liebsten?": "Which position do you like to play most?",
  "Auf welcher Position spielst du am liebsten, und wie möchtest du starten?": "Which position do you like to play most, and how would you like to start?",
  "Position": "Position",
  "Torwart": "Goalkeeper",
  "Abwehr": "Defence",
  "Mittelfeld": "Midfield",
  "Sturm": "Forward",
  "Angriff": "Forward",
  "Flexibel": "Flexible",
  "Los geht's": "Let's go",
  "Noch eine Bestätigung, dann kannst du loslegen.": "One more confirmation and you are ready to go.",
  // LESEHILFE, rechtlich NICHT geprüft (Kanzlei-Frage 29): verbindlich bleibt Deutsch. Gilt für die Zustimmungszeile und ihre Fehlermeldung.
  "Ich akzeptiere die Datenschutzerklärung und die Hausordnung.": "I accept the privacy policy and the house rules.",
  "Du trittst {team} bei.": "You are joining {team}.",
  "Geburtsdatum eingegeben": "Date of birth entered",
  "Ändern": "Change",
  "Das Geburtsdatum wird nicht im Entwurf gespeichert. Bitte gehe mit „Zurück“ zum Schritt „Alter“ und gib es erneut ein.": "The date of birth is not kept in the draft. Please use “Back” to return to the “Age” step and enter it again.",
  // LESEHILFE, rechtlich NICHT geprüft (Kanzlei-Frage 29): verbindlich bleibt Deutsch. Gilt für die Sichtbarkeitswahl samt Gäste-Text.
  "Wer darf dein Profil sehen?": "Who can see your profile?",
  "Nein, nur ich": "No, only me",
  "Angemeldete Mitglieder": "Signed-in members",
  "Auch Gäste ohne Anmeldung": "Also guests without signing in",
  "Dein Name steht in Teams, Lobbys und Ergebnissen immer. Mitglieder sehen mit Freigabe zusätzlich Statistik, Abzeichen und Teams": "Your name always appears in teams, lobbies and results. With your permission, members also see statistics, badges and teams",
  "; Gäste (Besucher ohne Anmeldung) dann {was}": "; guests (visitors who are not signed in) then see {was}",
  [GAST_SICHT_TEXT]: "name, profile picture, city, position, statistics (games, wins, draws, losses, goals, rank in the city), playing strength (Elo), badges (including the pro badge) and teams",
  "Du bist unter 18: Dein Profil ist nicht für Gäste sichtbar und du erscheinst nicht in den Ranglisten.": "You are under 18: your profile is not visible to guests and you do not appear in the rankings.",
  "Du kannst das jederzeit in den Einstellungen ändern.": "You can change this in the settings at any time.",
  "Ich wurde eingeladen": "I was invited",
  "Ich werde selbst Captain": "I will be a captain myself",
  "Erst mal umschauen": "Just looking around first",
  "Wie möchtest du starten?": "How would you like to start?",
  "Spiele und Turniere gibt es mit einem Team.": "Games and tournaments need a team.",
  "Einladungslink einfügen": "Paste your invitation link",
  "Prüfe…": "Checking…",
  "Link prüfen": "Check link",
  "Du trittst {team} ({stadt}) bei · {zahl} Spieler. Nach dem Einrichten geht es direkt dorthin.": "You are joining {team} ({stadt}) · {zahl} players. After setup you go straight there.",
  "Nach dem Einrichten gründest du dein Team und lädst deine Mitspieler per Link ein.": "After setup you create your team and invite your teammates with a link.",
  "Du kannst dich in Ruhe umsehen. Spiele und Turniere mit deinem Team gibt es erst, wenn du in einem Team bist; Team gründen oder einem Team beitreten kannst du jederzeit nachholen.":
    "Take your time looking around. Games and tournaments with your team start once you are in a team; you can create or join a team at any time.",
  "Stadt eingeben oder wählen": "Type or choose a city",
  "Städte": "Cities",
  "Keine Stadt gefunden.": "No city found.",
  "1 Stadt gefunden.": "1 city found.",
  "{n} Städte gefunden.": "{n} cities found.",
  "Keine Stadt gefunden. Prüfe die Schreibweise.": "No city found. Check the spelling.",
  "Tippe, um zu suchen, oder wähle aus der Liste.": "Type to search or pick from the list.",
  "Bitte wähle eine Stadt aus der Liste.": "Please pick a city from the list.",
  // Fehlertexte (Prüfung in Oberfläche und Server)
  "Bitte gib einen Namen an (mindestens 2 Zeichen).": "Please enter a name (at least 2 characters).",
  "Bitte wähle eine Stadt.": "Please choose a city.",
  "Bitte wähle eine Position.": "Please choose a position.",
  "Bitte akzeptiere Datenschutz und Hausordnung.": "Please accept the privacy policy and the house rules.",
  "Bitte gib dein Geburtsdatum an.": "Please enter your date of birth.",
  "Bitte gib ein gültiges Geburtsdatum an (nicht in der Zukunft).": "Please enter a valid date of birth (not in the future).",
  "Bitte gib den Tag an.": "Please enter the day.",
  "Bitte gib den Monat an.": "Please enter the month.",
  "Bitte gib das Jahr an.": "Please enter the year.",
  "Der Tag liegt zwischen 1 und 31.": "The day is between 1 and 31.",
  "Der Monat liegt zwischen 1 und 12.": "The month is between 1 and 12.",
  "Das Jahr hat vier Ziffern, zum Beispiel 1995.": "The year has four digits, for example 1995.",
  "Bitte gib ein Jahr ab 1900 an.": "Please enter a year from 1900 on.",
  "Dieses Datum gibt es nicht (zum Beispiel den 31. Februar).": "This date does not exist (for example 31 February).",
  "Das Datum liegt in der Zukunft.": "The date is in the future.",
  "Bitte wähle, wie du starten möchtest.": "Please choose how you want to start.",
  "Bitte füge deinen Einladungslink ein und prüfe ihn, oder wähle eine andere Möglichkeit.": "Please paste your invitation link and check it, or choose another option.",
  "Bitte wähle, wer dein Profil sehen darf.": "Please choose who can see your profile.",
  [translate("de", "team.einladung.ungueltig")]: translate("en", "team.einladung.ungueltig"),
  [translate("de", "team.einladung.zuViele")]: translate("en", "team.einladung.zuViele"),
};

/** Nur in der englischen Ansicht, an den Texten mit Rechtsbezug. */
export const LESEHILFE_EN = "This English text is a reading aid. The German version is binding.";

export function wk(locale: Locale, deutsch: string, vars?: Record<string, string | number>): string {
  const text = (locale === "en" ? EN[deutsch] : undefined) ?? deutsch;
  return vars ? text.replace(/\{(\w+)\}/g, (ganz, k: string) => String(vars[k] ?? ganz)) : text;
}

/** Fehler je Feld in der gewählten Sprache. */
export const wkFehler = (locale: Locale, fehler: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(fehler).map(([k, v]) => [k, wk(locale, v)]));
