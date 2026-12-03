import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady, clickWhenReady } from "./flows";
import { closeContexts, closeTestDb, futureLocal, newUser, run } from "./helpers";
import { alsAltspiel, vollesTeamAnlegen } from "./helpers-team";
import { query, seedCardReady, setPlatformSetting, userIdByEmail } from "./helpers-db";

// Vertrag 012, AC-8: Nachrücken kann nur, wer eine Karte hinterlegt hat. Ein Wartender (Platz ohne Team) muss das in der Lobby tun können,
// auch noch nach der Bestätigung beider Captains (die Lobby leitet ihn dann nicht zur Übersicht um). Fake-Pfad wie karte-lobby.spec.ts.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

const slow = expect.configure({ timeout: 40_000 });

test.beforeEach(async () => {
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
});
test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

async function person(browser: Browser, key: string): Promise<{ key: string; page: Page }> {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, key);
  return { key, page };
}
const idOf = (key: string) => userIdByEmail(`${key}-${run}@test.local`);
const platz = async (matchId: string, userId: string) => (await query<{ team_id: string | null; card_status: string }>("select team_id, card_status from match_participants where match_id = $1 and user_id = $2", [matchId, userId]))[0];

async function karteHinterlegen(page: Page) {
  await expect(page.getByTestId("waitlist-card-hint")).toBeVisible();
  await page.getByLabel(/Ich erlaube Soccaz/).check();
  await clickReady(page.getByTestId("card-fake"));
}

test("Wartende hinterlegen ihre Karte in der Lobby, vor und nach der Bestätigung beider Captains", async ({ browser }) => {
  test.setTimeout(600_000);
  const org = await person(browser, "wlorg");
  await vollesTeamAnlegen(org.page, org.key, run);
  await org.page.goto("/app/privatspiel/neu");
  await org.page.getByLabel("Anstoß (Datum und Uhrzeit)").fill(futureLocal(6, "19:00"));
  await org.page.getByLabel("Halle und Adresse").fill(`E2E Wartehalle ${run}, Hauptstr. 8`);
  await slow(org.page.getByLabel("Spieler insgesamt")).toHaveValue("10");
  await org.page.getByLabel("Spieler insgesamt").fill("12");
  await org.page.getByLabel("Miete als Betrag").check();
  await org.page.getByLabel("Hallenmiete in Euro").fill("80");
  await clickReady(org.page.getByRole("button", { name: "Privatspiel anlegen" }));
  await slow(org.page).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const matchId = org.page.url().split("/").pop()!;
  await alsAltspiel(matchId); // Einzelspieler-Szenario: Altspiel (Veranstalter teilt ein)
  await org.page.reload();
  const lobby = new RegExp(`/lobby/${matchId}$`);
  const uebersicht = new RegExp(`/lobby/${matchId}/uebersicht$`);
  const link = await org.page.getByTestId("game-invite").getByRole("textbox").inputValue();

  // sieben Plätze aus dem Seed, zusammen mit dem Veranstalter 8 Eingeteilte
  const gesetzt: string[] = [];
  for (let i = 1; i <= 7; i++) {
    const [u] = await query<{ id: string }>("insert into users (email, name) values ($1, $2) returning id", [`wlseed${i}-${run}@test.local`, `Warte Seed ${i}`]);
    await query("insert into match_participants (match_id, user_id) values ($1, $2)", [matchId, u.id]);
    gesetzt.push(u.id);
  }
  org.page.on("dialog", (d) => void d.accept());
  await org.page.reload();
  await clickReady(org.page.getByRole("button", { name: "Zufällig einteilen" }));
  await slow.poll(async () => (await query("select 1 from match_participants where match_id = $1 and team_id is null", [matchId])).length).toBe(0);

  // zwei kommen danach per Link: sie warten (ohne Team)
  const frueh = await person(browser, "wlfrueh");
  const spaet = await person(browser, "wlspaet");
  for (const p of [frueh, spaet]) {
    await p.page.goto(link);
    await slow(p.page).toHaveURL(lobby, { timeout: 40_000 });
    expect((await platz(matchId, await idOf(p.key))).team_id).toBeNull();
  }

  // vor der Bestätigung: Karte hinterlegen, der Platz wird bereit
  await karteHinterlegen(frueh.page);
  await slow(frueh.page.getByTestId("card-ready-text")).toContainText("nachrücken");
  await expect(frueh.page.getByTestId("card-ready-text")).toContainText("ohne weitere Bestätigung");
  await expect(frueh.page.getByTestId("card-costs")).not.toContainText("zur Frist von deiner Karte");
  expect(await platz(matchId, await idOf(frueh.key))).toMatchObject({ team_id: null, card_status: "card_ready" });

  // echte Bestätigung beider Teams durch den Veranstalter
  await seedCardReady(matchId, await idOf(org.key));
  for (const id of gesetzt) await seedCardReady(matchId, id);
  await query("update match_participants set ready_at = now() where match_id = $1 and user_id = any($2::uuid[])", [matchId, gesetzt]);
  await org.page.reload();
  await clickWhenReady(org.page, "Ich bin bereit");
  await slow(org.page.getByRole("button", { name: "Nicht mehr bereit" })).toBeVisible();
  await org.page.reload();
  await clickReady(org.page.getByRole("button", { name: "Ja, mein Team ist komplett: Preis bestätigen und zahlungspflichtig zusagen" }));
  await slow.poll(async () => (await query<{ a: Date | null }>("select away_final_at as a from matches where id = $1", [matchId]))[0].a).not.toBeNull();

  // mit Karte: wie alle zur Übersicht
  await frueh.page.goto(`/lobby/${matchId}`);
  await slow(frueh.page).toHaveURL(uebersicht);
  // ohne Karte: die Lobby bleibt, hinterlegen geht noch; danach Übersicht
  await spaet.page.goto(`/lobby/${matchId}`);
  await expect(spaet.page).toHaveURL(lobby);
  await karteHinterlegen(spaet.page);
  await slow.poll(async () => (await platz(matchId, await idOf(spaet.key))).card_status).toBe("card_ready");
  await spaet.page.goto(`/lobby/${matchId}`);
  await slow(spaet.page).toHaveURL(uebersicht);
});
