import { expect, type Page } from "@playwright/test";

/** Die Hallenliste ist seitenweise (Backlog 442): die Seiten einer Stadt der Reihe nach öffnen. true = die Seite mit der Halle ist offen; false = auf keiner Seite. */
export async function oeffneHallenSeiteMit(page: Page, name: string, city = "Essen"): Promise<boolean> {
  for (let n = 1; n <= 200; n++) {
    await page.goto(`/hallen?city=${encodeURIComponent(city)}&page=${n}`);
    await expect(page.getByTestId("halle-anfragen-link")).toBeVisible({ timeout: 60_000 });
    if (await page.getByText(name).count()) return true;
    if ((await page.getByRole("link", { name: "Weiter", exact: true }).count()) === 0) return false;
  }
  throw new Error("Hallenliste: mehr als 200 Seiten");
}
