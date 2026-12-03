import { expect, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { devLogin, onboard } from "./helpers";

// Hilfen für Specs, die mit eingeschaltetem Look (look_start_enabled) laufen. Der geteilte Helfer `onboard` in helpers.ts arbeitet mit Auswahlfeldern (select) und bleibt für alle Specs mit
// Schalter AUS unverändert; im Look sind Stadt (Combobox mit Suche) und Position (fünf Knöpfe) andere Bedienelemente. `onboardAuto` erkennt die Oberfläche und nimmt den passenden Weg.

/**
 * Willkommen im Look: geht die Schritte nach der Schrittkennung bis „Los geht's“ (Tippen und Auswählen), Geburtsdatum als ISO; wie onboard() in helpers.ts unabhängig von Zahl und Reihenfolge der Schritte
 * (mit und ohne Zusammenfassung, mit „profil“, mit gemeinsamem „start“). Klicks heute: Stadt 2 (Feld, Eintrag), Position 1, 4 x Weiter, Häkchen, Los geht's.
 */
export async function onboardLook(page: Page, birthDate: string, stadt = "Gelsenkirchen", position = "Sturm") {
  await expect(page).toHaveURL(/\/willkommen/);
  const form = page.getByTestId("assistent");
  const weiter = page.getByTestId("assistent-weiter");
  const schrittId = async () => ((await page.locator('[data-testid^="assistent-form-"]').first().getAttribute("data-testid", { timeout: 30_000 })) ?? "").replace("assistent-form-", "");
  const positionWaehlen = async () => {
    const knopf = form.getByRole("radio", { name: position, exact: true });
    if ((await knopf.count()) > 0 && !(await knopf.isChecked())) await clickReady(knopf);
  };
  const waehleAngebotene = async () => {
    for (const gruppe of await form.getByRole("radiogroup").all()) {
      if ((await gruppe.getByRole("radio", { checked: true }).count()) > 0) continue;
      for (const muster of [/^Nein/, /Erst mal umschauen/]) {
        const option = gruppe.getByRole("radio", { name: muster });
        if ((await option.count()) > 0) {
          await clickReady(option.first());
          break;
        }
      }
    }
  };
  for (let zug = 0; zug < 10; zug++) {
    const id = await schrittId();
    if (id === "abschluss") {
      await form.getByRole("checkbox").check();
      await clickReady(page.getByRole("button", { name: "Los geht's" }));
      return;
    }
    if (id === "spieler") {
      await clickReady(form.getByRole("combobox", { name: /Stadt/ }));
      await clickReady(page.getByRole("option", { name: stadt, exact: true }));
    } else if (id === "position") await positionWaehlen();
    else if (id === "alter") await form.getByLabel("Geburtsdatum").fill(birthDate);
    else if (id === "profil") await waehleAngebotene();
    else if (id === "start") {
      await positionWaehlen();
      await waehleAngebotene();
    } else if (id !== "zusammenfassung") throw new Error(`Willkommen: unbekannter Schritt "${id}"`);
    const nummer = await form.getAttribute("data-schritt");
    await clickReady(weiter);
    await expect(form).not.toHaveAttribute("data-schritt", nummer ?? "");
  }
  throw new Error("Willkommen: nach 10 Schritten kein Abschluss");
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
