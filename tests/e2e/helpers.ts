import { expect, type Page } from "@playwright/test";
import { dbUrlAllowed } from "../integration/db-guard";

export const run = Date.now().toString(36);

export async function devLogin(page: Page, email: string, name: string, next?: string) {
  await page.goto(next ? `/anmelden?next=${encodeURIComponent(next)}` : "/anmelden");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Als Dev-Nutzer anmelden" }).click();
}

/**
 * Spieler-Onboarding (Assistent, AC-26): geht den Ablauf Schritt für Schritt nach der SCHRITTKENNUNG des Assistenten (data-testid "assistent-form-<id>") bis „Los geht's“, statt eine feste
 * Reihenfolge zu klicken. So bleibt der Helfer grün, wenn sich Schritte ändern: heute Du, Position, Alter, Zusammenfassung, Abschluss; ebenso mit einem Schritt „profil“ (Profil für Gäste),
 * ohne Zusammenfassung und mit einem gemeinsamen Schritt „start“ (Dein Start) (Position, Profil für Gäste, Rolle). Jeder Schritt tut genau das Gleiche wie bisher (Stadt Gelsenkirchen, Position Angriff, Geburtsdatum,
 * Häkchen); Felder und Knöpfe sind bis zur Hydration gesperrt (Backlog 224), Playwright wartet auf "enabled". Alles nur innerhalb des Assistenten adressieren (strict mode).
 * Nach jedem Weiter wird auf den NÄCHSTEN Schritt gewartet: bei einem Fehler (z. B. Pflichtfeld) kommt eine klare Meldung "data-schritt", nicht "Checkbox nicht gefunden".
 * Nur angebotene Wahlen werden getroffen: das Profil für Gäste erscheint erst ab 18 („Nein, nur für angemeldete Mitglieder“), die Einstiegsweiche nur ohne Einladungslink („Erst mal umschauen“: das Ziel /app bleibt, es wird kein Team gegründet und keine Einladung eingelöst).
 */
export async function onboard(page: Page, birthDate: string) {
  await expect(page).toHaveURL(/\/willkommen/);
  const form = page.getByTestId("assistent");
  const weiter = page.getByTestId("assistent-weiter");
  const schrittId = async () => {
    const kennung = await page.locator('[data-testid^="assistent-form-"]').first().getAttribute("data-testid", { timeout: 30_000 });
    return (kennung ?? "").replace("assistent-form-", "");
  };
  // Wahl in Knopfgruppen (Radio): nur wenn angeboten und noch nichts gewählt; erste passende Option
  const waehleAngebotene = async () => {
    for (const gruppe of await form.getByRole("radiogroup").all()) {
      if ((await gruppe.getByRole("radio", { checked: true }).count()) > 0) continue;
      for (const muster of [/^Nein/, /Erst mal umschauen/]) {
        const option = gruppe.getByRole("radio", { name: muster });
        if ((await option.count()) > 0) {
          await option.first().check();
          break;
        }
      }
    }
  };
  for (let zug = 0; zug < 10; zug++) {
    const id = await schrittId();
    if (id === "abschluss") {
      await form.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Los geht's" }).click();
      return;
    }
    if (id === "spieler") await form.getByLabel("Stadt").selectOption("Gelsenkirchen");
    else if (id === "position") await form.getByLabel("Position").selectOption("Angriff");
    else if (id === "alter") await form.getByLabel("Geburtsdatum").fill(birthDate);
    else if (id === "profil") await waehleAngebotene();
    else if (id === "start") {
      const position = form.getByLabel("Position");
      if ((await position.count()) > 0) await position.selectOption("Angriff");
      await waehleAngebotene();
    } else if (id !== "zusammenfassung") throw new Error(`Willkommen: unbekannter Schritt "${id}"`);
    const nummer = await form.getAttribute("data-schritt");
    await weiter.click();
    await expect(form).not.toHaveAttribute("data-schritt", nummer ?? "");
  }
  throw new Error("Willkommen: nach 10 Schritten kein Abschluss");
}

/** Neuer Nutzer, eingeloggt und eingerichtet. */
export async function newUser(page: Page, key: string) {
  await devLogin(page, `${key}-${run}@test.local`, `Spieler ${key}`);
  await onboard(page, "1995-05-05");
  await expect(page).toHaveURL(/\/app$/);
}

export async function createTeam(page: Page, name: string) {
  await page.goto("/app/teams/neu");
  await page.getByLabel("Teamname").fill(name);
  await page.getByRole("button", { name: "Team gründen" }).click();
  // Achtung: /app/teams/neu enthält ebenfalls "/teams/". Erst die Teamseite /teams/<slug> abwarten.
  await page.waitForURL((url) => /^\/teams\/[a-z0-9-]+$/.test(url.pathname));
}

/** "2026-11-05T20:00" in n Tagen ab heute (Berliner Ortszeit grob), immer in der Zukunft. */
export function futureLocal(days: number, time = "20:00"): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${time}`;
}

/** Nach jedem Test alle selbst erzeugten Browser-Kontexte schließen (sonst bleiben sie offen und belasten den Dev-Server). */
export async function closeContexts(browser: import("@playwright/test").Browser) {
  await Promise.all(browser.contexts().map((c) => c.close()));
}

// ---------------------------------------------------------------------------------------------
// Direkter Datenbankzugriff für Testdaten (nur lokal). Spart Zeit bei Szenarien mit vielen Spielern.
// ---------------------------------------------------------------------------------------------
import { existsSync } from "node:fs";
import { Pool } from "pg";

let pool: Pool | undefined;
export function testDb(): Pool {
  if (!pool) {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const url = process.env.DATABASE_URL!;
    if (!dbUrlAllowed(url)) throw new Error("Test-Seeding nur gegen lokale Datenbank");
    pool = new Pool({ connectionString: url, max: 2 });
  }
  return pool;
}

export async function closeTestDb() {
  await pool?.end();
  pool = undefined;
}

/** Legt einen fertig eingerichteten Nutzer an (ohne Login). */
export async function seedUser(key: string, name = `Spieler ${key}`): Promise<string> {
  const { rows } = await testDb().query(
    `insert into users (email, name, city, position, onboarded_at, age_confirmed_at, terms_accepted_at)
     values ($1, $2, 'Gelsenkirchen', 'Mittelfeld', now(), now(), now()) returning id`,
    [`${key}-${run}@test.local`, name],
  );
  return rows[0].id;
}

export async function teamIdByName(name: string): Promise<string> {
  const { rows } = await testDb().query("select id from teams where name = $1", [name]);
  return rows[0].id;
}

export async function addTeamMember(teamId: string, userId: string) {
  await testDb().query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player') on conflict do nothing", [teamId, userId]);
}

export async function addParticipant(matchId: string, userId: string, teamId: string | null, ready = false) {
  await testDb().query(
    "insert into match_participants (match_id, user_id, team_id, ready_at) values ($1, $2, $3, $4) on conflict do nothing",
    [matchId, userId, teamId, ready ? new Date() : null],
  );
}

export function matchIdFromUrl(url: string): string {
  const m = /\/lobby\/([0-9a-f-]{36})/.exec(url);
  if (!m) throw new Error(`Keine Lobby-URL: ${url}`);
  return m[1];
}
