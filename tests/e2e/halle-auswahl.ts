import { expect, type Page } from "@playwright/test";

// Backlog 569: Ein Spielort ist eine Halle aus der Liste. Die Testhallen legt tests/e2e/global-setup.ts je Stadt an (aktiv, freigegeben, ohne Betreiberzugang, nie gelöscht).
export const testHalleName = (stadt: string) => `E2E Testhalle ${stadt}`;

/** Privatspiel-Formular: wählt die Testhalle der gerade gewählten Stadt. */
export async function halleWaehlen(page: Page, stadt?: string): Promise<string> {
  const s = stadt ?? (await page.getByLabel("Stadt").inputValue());
  await page.getByLabel("Halle aus der Liste").selectOption({ label: testHalleName(s) });
  return testHalleName(s);
}

/** Lobby (Spielort festlegen): wählt die Testhalle der Stadt und speichert. */
export async function ortWaehlenLobby(page: Page, stadt = "Essen") {
  await page.getByLabel("Halle", { exact: true }).selectOption({ label: `${testHalleName(stadt)} (${stadt})` });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible({ timeout: 3000 });
}
