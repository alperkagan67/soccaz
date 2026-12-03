import { expect, test } from "@playwright/test";
import { closeContexts, closeTestDb, devLogin, onboard, run } from "./helpers";
import { query } from "./helpers-db";

// Backlog 366: Wer direkt „Turnier anlegen“ will, wird im Willkommen nicht abgehängt: Der erste Schritt sagt, dass es zurückgeht, und danach steht die Person wieder dort.
test.setTimeout(180_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

test("Veranstalter ohne eingerichtetes Konto: Satz im ersten Schritt, danach zurück zu „Turnier anlegen“", async ({ browser }) => {
  const email = `wt1-${run}@test.local`;
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, email, "Spieler wt1", "/app/turniere/neu");
  await page.waitForURL(/\/willkommen\?next=/, { timeout: 90_000 });
  await expect(page.getByTestId("zurueck-zum-turnier")).toHaveText("Danach geht es zurück zum Turnier.", { timeout: 60_000 });
  await query("update users set is_organizer = true where email = $1", [email]); // Freischaltung durch den Admin
  await onboard(page, "1990-05-05");
  await expect(page).toHaveURL(/\/app\/turniere\/neu$/, { timeout: 90_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Turnier anlegen" })).toBeVisible();
  await expect(page.getByTestId("organizer-info")).toHaveCount(0);
});

test("anderes Ziel: kein Turnier-Satz", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, `wt2-${run}@test.local`, "Spieler wt2");
  await page.waitForURL(/\/willkommen/, { timeout: 90_000 });
  await expect(page.getByTestId("assistent-weiter")).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId("zurueck-zum-turnier")).toHaveCount(0);
});
