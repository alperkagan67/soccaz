import { expect, test } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts } from "./helpers";

// Hilfe auf Englisch (docs/ux/hilfe-de-en.md): der Cookie socaz_locale=en zeigt die englische Hilfe; Deutsch bleibt der Standard; die Zahlungen-AUS-Fassung nennt kein Geld.
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Hilfe auf Englisch: Titel, Frage, Link; Deutsch bleibt Standard", async ({ browser, baseURL }) => {
  const en = await (await browser.newContext({ storageState: { cookies: [{ name: "socaz_locale", value: "en", domain: new URL(baseURL ?? "http://127.0.0.1:3100").hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } })).newPage();
  await en.goto("/hilfe");
  await expect(en.getByRole("heading", { name: "Help and questions", level: 1 })).toBeVisible({ timeout: 60_000 });
  await expect(en.getByText("What is Socaz?")).toBeVisible();
  await expect(en.getByRole("link", { name: "contact page" }).first()).toHaveAttribute("href", "/kontakt");
  const de = await (await browser.newContext()).newPage();
  await de.goto("/hilfe");
  await expect(de.getByRole("heading", { name: "Hilfe und Fragen", level: 1 })).toBeVisible({ timeout: 60_000 });
  await expect(de.getByText("Was ist Socaz?")).toBeVisible();
});

test("Sprachumschalter nur auf /hilfe: Fußzeile ohne Umschalter, Wechsel zeigt Englisch, der Cookie gilt auf anderen Seiten", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "English" })).toHaveCount(0);
  await page.goto("/hilfe");
  await clickReady(page.getByRole("button", { name: "English" }));
  await expect(page.getByRole("heading", { name: "Help and questions", level: 1 })).toBeVisible({ timeout: 60_000 });
  await page.goto("/anmelden");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto("/hilfe");
  await clickReady(page.getByRole("button", { name: "Deutsch" }));
  await expect(page.getByRole("heading", { name: "Hilfe und Fragen", level: 1 })).toBeVisible();
});
