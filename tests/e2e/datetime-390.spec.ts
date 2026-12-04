import { expect, test } from "@playwright/test";
import { closeContexts, closeTestDb, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";
import { newUserLook } from "./helpers-look";

// Backlog 419: Datum und Uhrzeit (datetime-local) auf 390 px. In „Privatspiel anlegen“ stand das Feld in einem Zwei-Spalten-Raster (nur ~156 px) und die Uhrzeit wurde abgeschnitten. Gemessen wird in den echten Formularen (Captain eines Teams), nicht nur in der Showcase.
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

for (const pfad of ["/app/privatspiel/neu", "/app/suche/neu"]) {
  test(`Anstoß-Feld auf 390 px: volle Breite, Datum und Uhrzeit nicht abgeschnitten (${pfad})`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    const key = `dt390${pfad.length}`;
    await newUserLook(page, key);
    const id = await userIdByEmail(`${key}-${run}@test.local`);
    const [team] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`DT Team ${key} ${run}`, `dt-${key}-${run}`.toLowerCase(), id]);
    await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, id]);
    try {
      await page.goto(pfad);
      const feld = page.locator('input[type="datetime-local"]').first();
      await expect(feld).toBeVisible({ timeout: 60_000 });
      const m = await feld.evaluate((e) => ({ breite: e.getBoundingClientRect().width, rechts: e.getBoundingClientRect().right, innen: e.scrollWidth <= e.clientWidth + 1 }));
      expect(m.breite, "das Feld hat die volle Breite (nicht in einer halben Spalte)").toBeGreaterThanOrEqual(300);
      expect(m.rechts, "rechter Rand im Bild").toBeLessThanOrEqual(390);
      expect(m.innen, "Datum und Uhrzeit stehen vollständig im Feld").toBe(true);
    } finally {
      await query("delete from team_members where team_id = $1", [team.id]);
      await query("delete from teams where id = $1", [team.id]);
    }
  });
}
