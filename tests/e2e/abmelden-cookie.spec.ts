import { expect, test } from "@playwright/test";
import { closeContexts, newUser } from "./helpers";
import { clickReady } from "./flows";
import { ABSICHT_COOKIE, ABSICHT_PFAD } from "../../src/lib/einladung-absicht";

// Abmelden löscht das Einladungs-Absichtscookie (ABSICHT_COOKIE, Pfad ABSICHT_PFAD); die Abmeldung selbst funktioniert unverändert (Rückkehr zur Startseite als Gast).
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Abmelden: Einladungs-Cookie danach weg, Abmeldung unverändert", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await newUser(page, "abmcookie");
  // ein Absichts-Cookie der angemeldeten Person (Wert beliebig: gelöscht wird nach Name und Pfad)
  await context.addCookies([{ name: ABSICHT_COOKIE, value: "x.y", domain: new URL(page.url()).hostname, path: ABSICHT_PFAD, httpOnly: true, sameSite: "Lax" }]);
  expect((await context.cookies()).some((c) => c.name === ABSICHT_COOKIE)).toBe(true);

  await page.goto("/app");
  await page.waitForLoadState("networkidle");
  await clickReady(page.getByTestId("user-menu-button"));
  await clickReady(page.getByTestId("user-menu").getByRole("menuitem", { name: "Abmelden" }));
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Anmelden" }).first()).toBeVisible(); // wieder Gast
  expect((await context.cookies()).some((c) => c.name === ABSICHT_COOKIE), "Cookie nach der Abmeldung weg").toBe(false);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/anmelden/); // die Sitzung ist wirklich beendet
});
