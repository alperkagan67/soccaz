import { expect, test } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";
import { clickReady, waitHydrated } from "./flows";

// Profil für Gäste sichtbar (Variante B): ein Bestandskonto (noch ohne Wahl) bekommt den Hinweis auf dem eigenen Profil und wählt in höchstens 3 Schritten (Profil öffnen, Häkchen 18+, "Ja");
// ein Gast sieht danach das Profil ohne Anmeldung (ohne Kommentare, ohne kommende Spiele, mit noindex), ein anderes Profil weiter nicht (Weiterleitung zur Anmeldung). 390 und 1440 Pixel.
test.setTimeout(180_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const VIEWPORTS = { handy: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
const ohneUeberlauf = async (page: import("@playwright/test").Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`Bestandshinweis: in drei Schritten für Gäste sichtbar; Gast sieht es, ein anderes Profil nicht (${name})`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    await newUser(page, `pgs${name}`);
    const id = await userIdByEmail(`pgs${name}-${run}@test.local`);
    const [zu] = await query<{ id: string }>("select id from users where id = $1", [id]);
    expect(zu.id).toBe(id);
    // Bestandskonto: nie gefragt (Neukonten bekommen die Wahl im Willkommen; dieser Test deckt den Bestand ab)
    await query("update users set profile_public = true, profile_guest_decided_at = null, profile_guest_visible = false where id = $1", [id]);

    // Schritt 1: Profil öffnen; der Hinweis steht oben
    await page.goto(`/spieler/${id}`);
    const hinweis = page.getByTestId("gast-profil-hinweis");
    await expect(hinweis).toContainText("Möchtest du dein Profil auch für Gäste sichtbar machen?");
    await waitHydrated(hinweis.getByRole("button", { name: /Ja, auch für Gäste sichtbar/ }));
    await ohneUeberlauf(page);

    // ohne Häkchen: klare Meldung, nichts ändert sich
    await clickReady(hinweis.getByRole("button", { name: /Ja, auch für Gäste sichtbar/ }));
    await expect(hinweis.getByRole("alert")).toContainText("mindestens 18");
    await expect(hinweis.getByRole("alert")).toBeInViewport(); // die Meldung steht über den Knöpfen und wird nicht von der unteren Leiste verdeckt
    const meldungY = (await hinweis.getByRole("alert").boundingBox())?.y ?? 0;
    const knopfY = (await hinweis.getByRole("button", { name: /Ja, auch für Gäste sichtbar/ }).boundingBox())?.y ?? 0;
    expect(meldungY, "Fehlermeldung über den Knöpfen").toBeLessThan(knopfY);
    expect((await query<{ g: boolean }>("select profile_guest_visible as g from users where id = $1", [id]))[0].g).toBe(false);

    // Schritt 2: Häkchen; Schritt 3: Ja
    await hinweis.getByRole("checkbox").check();
    await clickReady(hinweis.getByRole("button", { name: /Ja, auch für Gäste sichtbar/ }));
    await expect(page.getByTestId("gast-profil-hinweis")).toHaveCount(0); // die Frage verschwindet, aber nicht still:
    await expect(page.getByTestId("gast-profil-bestaetigung")).toContainText("Dein Profil ist jetzt für Gäste sichtbar"); // Bestätigung bleibt stehen
    const [z] = await query<{ g: boolean; d: Date | null }>("select profile_guest_visible as g, profile_guest_decided_at as d from users where id = $1", [id]);
    expect(z.g).toBe(true);
    expect(z.d).not.toBeNull();

    // Gast (ohne Anmeldung): das Profil ist sichtbar, ohne Weiterleitung; keine Kommentare, keine kommenden Spiele; noindex
    const gast = await (await browser.newContext({ viewport })).newPage();
    const antwort = await gast.goto(`/spieler/${id}`);
    expect(antwort?.status()).toBe(200);
    await expect(gast).toHaveURL(new RegExp(`/spieler/${id}$`));
    await expect(gast.getByRole("heading", { level: 1 })).toContainText(`Spieler pgs${name}`);
    await expect(gast.getByRole("heading", { name: "Kommentare" })).toHaveCount(0);
    await expect(gast.getByLabel("Kommende Spiele")).toHaveCount(0);
    await expect(gast.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await ohneUeberlauf(gast);

    // ein anderes Profil (nur für Mitglieder sichtbar): Weiterleitung zur Anmeldung, kein Name im HTML
    const [anderes] = await query<{ id: string }>("select id from users where id <> $1 and onboarded_at is not null and profile_public and not profile_guest_visible and banned_at is null limit 1", [id]);
    const g2 = await (await browser.newContext({ viewport })).newPage();
    await g2.goto(`/spieler/${anderes.id}`);
    await expect(g2).toHaveURL(/\/anmelden/);
    expect(await g2.content()).not.toContain("Spieler pgs");

    // Wieder ausschalten (Einstellungen): der Gast wird wieder zur Anmeldung geleitet
    await query("update users set profile_guest_visible = false where id = $1", [id]);
    await gast.goto(`/spieler/${id}`);
    await expect(gast).toHaveURL(/\/anmelden/);
  });
}

test("Einstellungen: Wahl mit Häkchen 18+ erst beim Einschalten, nichts vorausgewählt beim Bestandskonto", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: VIEWPORTS.handy })).newPage();
  await newUser(page, "pgset");
  const id = await userIdByEmail(`pgset-${run}@test.local`);
  await query("update users set profile_public = true, profile_guest_decided_at = null, profile_guest_visible = false where id = $1", [id]);
  await page.goto("/app/einstellungen/profil");
  const box = page.getByTestId("gast-profil");
  await expect(box.getByTestId("gast-profil-frage")).toBeVisible();
  await expect(box.getByRole("radio", { name: /Ja, auch ohne Anmeldung sichtbar/ })).not.toBeChecked();
  await expect(box.getByRole("radio", { name: /Nein, nur für angemeldete Mitglieder/ })).not.toBeChecked();
  await expect(box.getByTestId("gast-profil-18")).toHaveCount(0);
  await waitHydrated(page.getByRole("button", { name: "Profil speichern" }));
  await box.getByRole("radio", { name: /Ja, auch ohne Anmeldung sichtbar/ }).check();
  await expect(box.getByTestId("gast-profil-18")).toBeVisible(); // das Häkchen erscheint erst jetzt
  await clickReady(page.getByRole("button", { name: "Profil speichern" }));
  await expect(page.locator("p.error")).toContainText("mindestens 18");
  await box.getByRole("checkbox", { name: /mindestens 18/ }).check();
  await clickReady(page.getByRole("button", { name: "Profil speichern" }));
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  expect((await query<{ g: boolean }>("select profile_guest_visible as g from users where id = $1", [id]))[0].g).toBe(true);
});
