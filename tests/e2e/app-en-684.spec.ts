import { expect, test, type Page } from "@playwright/test";
import { devLogin, run, seedUser } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Backlog 684: /app auf Englisch: die Knöpfe (Spiel suchen/anbieten, Team gründen, Privatspiel anlegen, Aktion des Stands) und die Spielarten-Karten stehen in der gewählten Sprache; Deutsch bleibt
// wie vorher. Teamlos und mit Team, Look AUS und AN. Der Schalter look_start_enabled wird am Ende auf den Stand davor zurückgesetzt. Fußzeilen-Link „Für Hallenbetreiber“ (Footer.tsx, Look AUS) folgt
// nach dem Merge von Backlog 679 (gleiche Datei); im Look (LookFuss) wird er hier schon geprüft.

const DEUTSCHE_KNOEPFE = ["Team gründen", "Spiel suchen", "Spiel anbieten", "Privatspiel anlegen", "Offene Spiele ansehen", "Turniere ansehen", "Turnier veranstalten", "Zur Lobby", "Herausforderung ansehen", "Für Hallenbetreiber"];
const DEUTSCHE_KARTE = ["Teamspiel", "Privatspiel", "Was möchtest du spielen", "Dein Team gegen", "Freundesgruppe", "Mehrere Teams", "Einladungslink des Veranstalters", "4 bis 16 Teams"];

// nur sichtbare Knöpfe und Links (im Look bleibt die Fußzeile des Layouts versteckt im Dokument)
async function knopftexte(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll("a, button")].filter((e) => (e as HTMLElement).getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden").map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean));
}

async function oeffneApp(page: Page, sprache: "de" | "en", baseURL: string, look: boolean) {
  await page.context().addCookies([{ name: "socaz_locale", value: sprache, url: baseURL }]);
  await page.goto("/app", { timeout: 90_000 });
  await expect(page.getByTestId("game-modes")).toBeVisible({ timeout: 60_000 });
  if (look) await expect(page.getByTestId("look-fuss")).toBeVisible({ timeout: 60_000 }); // erst danach ist die Layout-Fußzeile ausgeblendet
}

test.describe.configure({ mode: "serial" });

for (const look of [false, true]) {
  for (const mitTeam of [false, true]) {
    test(`/app Englisch und Deutsch: ${mitTeam ? "mit Team" : "teamlos"}, Look ${look ? "AN" : "AUS"}`, async ({ page, baseURL }) => {
      const key = `e684${look ? "a" : "x"}${mitTeam ? "t" : "o"}`;
      const email = `${key}-${run}@test.local`;
      const vorher = (await query<{ value: unknown }>("select value from settings where key = 'look_start_enabled'"))[0]?.value ?? false;
      try {
        await setPlatformSetting("look_start_enabled", look);
        const id = await seedUser(key, "Erna Test");
        if (mitTeam) {
          const [team] = await query<{ id: string }>("insert into teams (name, slug, city, color, created_by) values ($1, $2, 'Essen', 'blue', $3) returning id", [`E684 Team ${key}`, `e684-team-${key}-${run}`, id]);
          await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, id]);
        }
        await devLogin(page, email, "Erna Test");
        await expect(page).not.toHaveURL(/anmelden/, { timeout: 60_000 });
        await page.goto("/app", { timeout: 90_000 });

        // Englisch
        await oeffneApp(page, "en", baseURL!, look);
        const karten = (await page.getByTestId("game-modes").innerText()).replace(/\s+/g, " ");
        for (const w of DEUTSCHE_KARTE) expect(karten, `EN Karten: "${w}"`).not.toContain(w);
        for (const w of ["Team game", "Private game", "Create a private game", "View tournaments", "Host a tournament"]) expect(karten, `EN Karten: ${w}`).toContain(w);
        const texte = await knopftexte(page);
        for (const w of DEUTSCHE_KNOEPFE) {
          if (w === "Für Hallenbetreiber" && !look) continue; // Footer.tsx (Look AUS) folgt nach dem Merge von 679
          expect(texte.filter((t) => t.includes(w)), `EN: deutscher Knopf "${w}"`).toEqual([]);
        }
        if (mitTeam) expect(texte.some((t) => t.includes("Find a game") || t.includes("Offer a game") || t.includes("Go to lobby")), "EN: Hauptaktion englisch").toBe(true);
        else expect(texte.some((t) => t.includes("Create a team")), "EN: Create a team").toBe(true);
        expect(texte.some((t) => t.includes("Find a game") || t.includes("Offer a game")), "EN: Einstieg Teamspiel").toBe(true);
        if (look) {
          expect(texte.some((t) => t.includes("For venue operators")), "EN: Look-Fußzeile").toBe(true);
          const fuss = (await page.getByTestId("look-fuss").innerText()).split(String.fromCharCode(10)).join(" ");
          for (const w of ["Rechtliches", "Entdecken", "Hilfe und Kontakt"]) expect(fuss, `EN Look-Fußzeile: ${w}`).not.toContain(w);
          expect(fuss).toContain("Legal");
        }

        // Deutsch: wie vorher
        await oeffneApp(page, "de", baseURL!, look);
        const kartenDe = (await page.getByTestId("game-modes").innerText()).replace(/\s+/g, " ");
        for (const w of ["Teamspiel", "Privatspiel", "Privatspiel anlegen", "Turniere ansehen", "Turnier veranstalten"]) expect(kartenDe, `DE Karten: ${w}`).toContain(w);
        const texteDe = await knopftexte(page);
        expect(texteDe.some((t) => t.includes(mitTeam ? "Spiel" : "Team gründen")), "DE: Hauptaktion deutsch").toBe(true);
        if (look) expect(texteDe.some((t) => t.includes("Für Hallenbetreiber")), "DE: Look-Fußzeile").toBe(true);
      } finally {
        await setPlatformSetting("look_start_enabled", vorher);
      }
    });
  }
}
