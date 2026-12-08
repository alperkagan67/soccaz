import { expect, test, type Browser } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, closeTestDb, devLogin, newUser, run } from "./helpers";
import { query, seedAdmin, seedOwner, setPlatformSetting } from "./helpers-db";

// Look-Schalter für Admin 1: Rechte (Spieler und Admin 2 sehen die Seite nicht), Rückfrage mit Folge, EIN und wieder AUS, Protokoll. Der Schalter wirkt auf die ganze Anwendung: seriell, danach wieder AUS.
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});

async function konto(browser: Browser, key: string, art: "owner" | "admin") {
  await (art === "owner" ? seedOwner(key) : seedAdmin(key));
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, `${key}-${run}@test.local`, `Admin ${key}`, "/admin");
  await expect(page).toHaveURL(/\/admin$/); // erst angemeldet, dann weiter (sonst läuft die nächste Navigation der Anmeldung davon)
  return page;
}

test("nur Admin 1 erreicht den Schalter", async ({ browser }) => {
  const spieler = await (await browser.newContext()).newPage();
  await newUser(spieler, "lsp");
  await spieler.goto("/admin/einstellungen");
  await expect(spieler).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);

  const admin2 = await konto(browser, "lsa2", "admin");
  await admin2.goto("/admin/einstellungen");
  await expect(admin2).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
  await expect(admin2.getByTestId("look-switch")).toHaveCount(0);
});

test("Admin 1 schaltet mit Rückfrage ein und wieder aus; das Protokoll hält beides fest", async ({ browser }) => {
  const owner = await konto(browser, "lso", "owner");
  await owner.goto("/admin/einstellungen");
  // der Schalter wirkt auf die ganze Anwendung: auch bei einem Fehlschlag mitten im Test geht er sofort wieder AUS
  try {
    const abschnitt = owner.getByTestId("look-switch");
    await expect(owner.getByTestId("look-switch-state")).toContainText("AUS");

    // Abbrechen ändert nichts
    await clickReady(abschnitt.getByRole("button", { name: "Neues Aussehen einschalten" }));
    const dialog = owner.getByRole("dialog");
    await expect(dialog).toContainText("Alle Besucher");
    await expect(dialog).toContainText("10 Sekunden");
    await clickReady(dialog.getByRole("button", { name: "Abbrechen" }));
    await expect(dialog).toBeHidden();
    await expect(owner.getByTestId("look-switch-state")).toContainText("AUS");

    await clickReady(abschnitt.getByRole("button", { name: "Neues Aussehen einschalten" }));
    await clickReady(owner.getByRole("dialog").getByRole("button", { name: "Für alle einschalten" }));
    await expect(owner.getByTestId("look-switch-state")).toContainText("EIN", { timeout: 30_000 });

    await clickReady(abschnitt.getByRole("button", { name: "Neues Aussehen ausschalten" }));
    await clickReady(owner.getByRole("dialog").getByRole("button", { name: "Für alle ausschalten" }));
    await expect(owner.getByTestId("look-switch-state")).toContainText("AUS", { timeout: 30_000 });

    const zeilen = await query<{ action: string }>(
      "select a.action from audit_log a join users u on u.id = a.actor_id where a.entity_id = 'look_start_enabled' and u.email = $1 order by a.at",
      [`lso-${run}@test.local`],
    );
    expect(zeilen.map((z) => z.action)).toEqual(["look.on", "look.off"]);
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});
