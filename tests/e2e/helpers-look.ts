import { expect, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { devLogin, onboard } from "./helpers";

// Hilfen für Specs, die mit eingeschaltetem Look (look_start_enabled) laufen. Der geteilte Helfer `onboard` in helpers.ts arbeitet mit Auswahlfeldern (select) und bleibt für alle Specs mit
// Schalter AUS unverändert; im Look sind Stadt (Combobox mit Suche) und Position (fünf Knöpfe) andere Bedienelemente. `onboardAuto` erkennt die Oberfläche und nimmt den passenden Weg.

/** Willkommen im Look: alle fünf Schritte bis „Los geht's“ (Tippen und Auswählen), Geburtsdatum als ISO. Klicks: Stadt 2 (Feld, Eintrag), Position 1, 4 x Weiter, Häkchen, Los geht's. */
export async function onboardLook(page: Page, birthDate: string, stadt = "Gelsenkirchen", position = "Sturm") {
  await expect(page).toHaveURL(/\/willkommen/);
  const form = page.getByTestId("assistent");
  const weiter = page.getByTestId("assistent-weiter");
  const schritt = (n: number) => expect(form).toHaveAttribute("data-schritt", String(n));
  await clickReady(form.getByRole("combobox", { name: /Stadt/ }));
  await clickReady(page.getByRole("option", { name: stadt, exact: true }));
  await clickReady(weiter);
  await schritt(2);
  await clickReady(form.getByRole("radio", { name: position, exact: true }));
  await clickReady(weiter);
  await schritt(3);
  await form.getByLabel("Geburtsdatum").fill(birthDate);
  await clickReady(weiter); // Zusammenfassung
  await schritt(4);
  await clickReady(weiter); // Abschluss
  await schritt(5);
  await form.getByRole("checkbox").check();
  await clickReady(page.getByRole("button", { name: "Los geht's" }));
}

/** Nimmt den Weg zur Oberfläche: im Look (Fokus-Layout des Assistenten) `onboardLook`, sonst der geteilte Helfer. */
export async function onboardAuto(page: Page, birthDate: string) {
  await expect(page).toHaveURL(/\/willkommen/);
  await expect(page.getByTestId("assistent")).toBeVisible({ timeout: 30_000 });
  if ((await page.locator(".assistent-look").count()) > 0) await onboardLook(page, birthDate);
  else await onboard(page, birthDate);
}

/** Neuer Nutzer, eingeloggt und eingerichtet (wie `newUser` aus helpers.ts, aber für beide Oberflächen). */
export async function newUserLook(page: Page, key: string) {
  const { run } = await import("./helpers");
  await devLogin(page, `${key}-${run}@test.local`, `Spieler ${key}`);
  await onboardAuto(page, "1995-05-05");
  await expect(page).toHaveURL(/\/app$/);
}
