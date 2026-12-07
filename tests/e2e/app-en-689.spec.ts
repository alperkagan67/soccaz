import { expect, test, type Page } from "@playwright/test";
import { devLogin, run, seedUser } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Backlog 689a: /app (Meine Spiele) steht in der gewählten Sprache: Titel, Begrüßung, „So startest du“, Zustandsmeldungen, Teams, Rollen, Schnellzugriff.
// Teamlos und mit Team, Look AUS und AN, Englisch und Deutsch. Der Schalter look_start_enabled wird am Ende auf den Stand davor zurückgesetzt.
// Nicht Teil (689b): Stand-Zeilen, Badge- und Gruppenwörter aus my-games.ts, Herausforderungen, Phase aus mygame.ts, Profil-Meta.

const DEUTSCH = ["Meine Spiele", "Meine Teams", "So startest du", "Schnellzugriff", "Mein Profil", "Rangliste", "Einstellungen", "Noch keine Spiele", "Du bist noch in keinem Team", "Du hast gerade kein Spiel", "Spiel ist angesetzt", "Wie funktioniert das?", "Einladungslink einfügen", "Ich habe einen Einladungslink", "Eure Herausforderungen", "Herausforderungen an euch", "Ansehen und annehmen", "Antwort bis", "fordert", "Mittelfeld"];

async function oeffneApp(page: Page, sprache: "de" | "en", baseURL: string, look: boolean): Promise<string> {
  await page.context().addCookies([{ name: "socaz_locale", value: sprache, url: baseURL }]);
  await page.goto("/app", { timeout: 90_000 });
  await expect(page.getByTestId("game-modes")).toBeVisible({ timeout: 60_000 });
  if (look) await expect(page.getByTestId("look-fuss")).toBeVisible({ timeout: 60_000 });
  return (await page.locator("main").first().innerText()).split(String.fromCharCode(10)).join(" ");
}

test.describe.configure({ mode: "serial" });

for (const look of [false, true]) {
  for (const mitTeam of [false, true]) {
    test(`/app Rest der Seite Englisch und Deutsch: ${mitTeam ? "mit Team" : "teamlos"}, Look ${look ? "AN" : "AUS"}`, async ({ page, baseURL }) => {
      const key = `e689${look ? "a" : "x"}${mitTeam ? "t" : "o"}`;
      const email = `${key}-${run}@test.local`;
      const vorher = (await query<{ value: unknown }>("select value from settings where key = 'look_start_enabled'"))[0]?.value ?? false;
      try {
        await setPlatformSetting("look_start_enabled", look);
        const id = await seedUser(key, "Erna Test");
        if (mitTeam) {
          const [team] = await query<{ id: string }>("insert into teams (name, slug, city, color, created_by) values ($1, $2, 'Essen', 'blue', $3) returning id", [`E689 Team ${key}`, `e689-team-${key}-${run}`, id]);
          await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, id]);
          // Backlog 689b2: Position im Untertitel und je eine ausgehende und eingehende Herausforderung (Abschnitt „Herausforderungen“)
          await query("update users set position = 'Mittelfeld', city = 'Essen' where id = $1", [id]);
          const gegnerId = await seedUser(`${key}g`, "Gerd Gegner");
          const [gegner] = await query<{ id: string }>("insert into teams (name, slug, city, color, created_by) values ($1, $2, 'Essen', 'red', $3) returning id", [`E689 Gegner ${key}`, `e689-gegner-${key}-${run}`, gegnerId]);
          await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [gegner.id, gegnerId]);
          await query("insert into match_requests (team_id, target_team_id, city, starts_at, duration_min, visibility, status) values ($1, $2, 'Essen', now() + interval '9 days', 60, 'private', 'open'), ($2, $1, 'Essen', now() + interval '10 days', 60, 'private', 'open')", [team.id, gegner.id]);
        }
        await devLogin(page, email, "Erna Test");
        await expect(page).not.toHaveURL(/anmelden/, { timeout: 60_000 });

        // Englisch
        const en = await oeffneApp(page, "en", baseURL!, look);
        expect(en, "EN: Begrüßung").toContain("Hey Erna");
        expect(await page.title(), "EN: Titel").toContain("My games");
        for (const w of DEUTSCH) expect(en, `EN: deutscher Text "${w}"`).not.toContain(w);
        expect(en, "EN: Schnellzugriff").toContain("My profile");
        if (mitTeam) {
          for (const w of ["My games", "My teams", "No games yet", "Captain", "Midfield", "Challenges to your team (1)", "Your challenges (1)", "View and accept", "challenges", "min"]) expect(en, `EN: ${w}`).toContain(w);
        } else {
          for (const w of look ? ["How to get started", "I have an invitation link", "Paste invitation link"] : ["How to get started", "How does it work?"]) expect(en, `EN: ${w}`).toContain(w);
        }

        // Deutsch: wie vorher
        const de = await oeffneApp(page, "de", baseURL!, look);
        expect(de, "DE: Begrüßung").toContain("Hey Erna");
        expect(await page.title(), "DE: Titel").toContain("Meine Spiele");
        expect(de, "DE: Schnellzugriff").toContain("Mein Profil");
        if (mitTeam) {
          for (const w of ["Meine Spiele", "Meine Teams", "Noch keine Spiele", "Captain", "Mittelfeld", "Herausforderungen an euch (1)", "Eure Herausforderungen (1)", "Ansehen und annehmen", "fordert"]) expect(de, `DE: ${w}`).toContain(w);
        } else {
          for (const w of look ? ["So startest du", "Ich habe einen Einladungslink"] : ["So startest du", "Wie funktioniert das?"]) expect(de, `DE: ${w}`).toContain(w);
        }
      } finally {
        await setPlatformSetting("look_start_enabled", vorher);
      }
    });
  }
}
