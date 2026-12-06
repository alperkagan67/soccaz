import { expect, test, type Browser } from "@playwright/test";
import { closeContexts, run, seedUser } from "./helpers";
import { query } from "./helpers-db";
import { expectCleanPhonePage, loginPhone, phonePage, seedFreeTournament, seedOrganizer, seedTeam } from "./turnier-tag-helpers";
import { knockout } from "@/lib/tournament";

// Papier-Fallback (t2q Option B): /turniere/<id>/druck = Tabelle ALLER Spiele mit leerem Ergebnisfeld + Bracket-Übersicht, hell, Querformat, ohne Kopf/Menü/Knöpfe, druckt OHNE JavaScript, noindex.
// Zugang wie die Turnierseite: öffentlich = jeder; PRIVAT nur mit gültigem Token oder als Veranstalter; sonst die neutrale Seite (kein Teamname, kein Turnierinhalt).
test.setTimeout(180_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function seedPlan(key: string, isPrivate: boolean) {
  const org = await seedOrganizer(key);
  const t = await seedFreeTournament(org.id, key, 4);
  const teams = [];
  for (let i = 0; i < 4; i++) teams.push(await seedTeam(t.id, `${key}${i}`, true));
  await query("update tournaments set status = 'running', bracket_generated_at = now(), starts_at = now() + interval '2 hours', registration_deadline = now() - interval '5 days', is_private = $2, invite_token = $3 where id = $1", [t.id, isPrivate, isPrivate ? `tok-${key}-${run}` : null]);
  const fixtures = knockout(teams.map((x) => x.teamId));
  const idOf = new Map<string, string>();
  const k = (s: { stage: string; round: number; slot: number }) => `${s.stage}|${s.round}|${s.slot}`;
  for (const f of fixtures) idOf.set(k(f), (await query<{ id: string }>("insert into tournament_matches (tournament_id, stage, round, slot, team_a, team_b) values ($1, $2, $3, $4, $5, $6) returning id", [t.id, f.stage, f.round, f.slot, f.a, f.b]))[0].id);
  for (const f of fixtures) if (f.feeds) await query("update tournament_matches set feeds_match_id = $1, feeds_side = $2 where id = $3", [idOf.get(k(f.feeds)), f.feeds.side, idOf.get(k(f))]);
  return { org, t, teams, token: isPrivate ? `tok-${key}-${run}` : null };
}

async function ohneJs(browser: Browser) {
  return (await browser.newContext({ javaScriptEnabled: false })).newPage();
}

test("OHNE JavaScript: Tabelle und Bracket sind SICHTBAR (nicht nur im HTML), leeres Ergebnisfeld, noindex", async ({ browser }) => {
  const { t, teams } = await seedPlan("dr1", false);
  const page = await ohneJs(browser);
  await page.goto(`/turniere/${t.id}/druck`);
  // Streaming: ohne JavaScript bleibt der nachgeladene Inhalt in versteckten Blöcken; die Druckseite hebt das über <noscript> auf (sonst bliebe das Blatt leer)
  await expect(page.getByTestId("druck-titel")).toBeVisible();
  await expect(page.getByTestId("druck-titel")).toContainText(`${t.name}: Spielplan`);
  await expect(page.getByTestId("druck-tabelle")).toBeVisible();
  // 4 Teams: 2 Halbfinals + Finale + Spaßspiel = 4 Zeilen in der Tabelle
  await expect(page.getByTestId("druck-spiel")).toHaveCount(4);
  const text = (await page.getByTestId("druck-tabelle").textContent()) ?? "";
  expect(text).toContain(teams[0].name);
  expect(text).toContain(teams[3].name);
  expect(text).toContain("____ : ____"); // leeres Ergebnisfeld zum Ausfüllen
  expect(text).toContain("GG ["); // Platz für Golden Goal / Neunmeter
  await expect(page.getByTestId("druck-bracket-spiel")).toHaveCount(3); // 2 Halbfinals + Finale
  await expect(page.getByTestId("druck-bracket-spiel").first()).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator("body > p").filter({ hasText: "Lädt" })).toBeHidden(); // der Ladehinweis steht nicht auf dem Blatt
  // Ohne JavaScript im DRUCK: Kopf, Menü, Fußzeile und Sprachwahl dürfen nicht mit aufs Blatt (sie liegen dann in versteckten DIVs, die body > header/footer-Regeln greifen dort nicht)
  await page.emulateMedia({ media: "print" });
  for (const sel of ["header", "footer", "nav"]) {
    const alle = page.locator(sel);
    for (let i = 0; i < (await alle.count()); i++) await expect(alle.nth(i), `${sel} #${i} im Druck`).toBeHidden();
  }
  expect(await page.locator("footer").count(), "die Fußzeile steht im HTML, sonst prüft der Test nichts").toBeGreaterThan(0);
  await expect(page.getByText("English")).toHaveCount(0); // die Fußzeile hat keinen Sprachumschalter mehr (nur /hilfe), also auch nichts, das aufs Blatt könnte
  await expect(page.getByTestId("druck-tabelle")).toBeVisible();
  await expect(page.getByTestId("druck-bracket-spiel")).toHaveCount(3);
  // kein verschachtelter Streaming-Block bleibt INNERHALB der Druckseite versteckt (sonst fehlte ein Teil auf dem Blatt)
  await expect(page.locator(".druck template")).toHaveCount(0);
  await expect(page.locator(".druck [hidden]")).toHaveCount(0);
});

test("Druck-Ansicht: Kopf, Menü, Fußzeile und Hinweise weg, schwarz auf weiß auch bei dunklem Gerät, Querformat", async ({ browser }) => {
  const { t } = await seedPlan("dr1b", false);
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/turniere/${t.id}/druck`);
  await expect(page.getByTestId("druck-tabelle")).toBeVisible({ timeout: 30_000 });
  // toBeHidden besteht auch ohne Element: erst Anzahl 1 und im Bildschirm sichtbar, dann im Druck unsichtbar
  await page.emulateMedia({ media: "screen", colorScheme: "dark" });
  for (const sel of ["body > header", "body > footer"]) {
    await expect(page.locator(sel)).toHaveCount(1);
    await expect(page.locator(sel)).toBeVisible();
  }
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await expect(page.locator("body > header")).toBeHidden();
  await expect(page.locator("body > footer")).toBeHidden();
  const farben = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color }));
  expect(farben).toEqual({ bg: "rgb(255, 255, 255)", fg: "rgb(0, 0, 0)" });
  const css = await page.evaluate(() => [...document.querySelectorAll("style")].map((s) => s.textContent).join(" "));
  expect(css).toContain("size: A4 landscape");
});

test("Veranstalter: Knopf 'Spielplan drucken' auf der Turnierseite (Handy, 44 px), Gast sieht ihn nicht", async ({ browser }) => {
  const { org, t } = await seedPlan("dr2", false);
  const page = await loginPhone(browser, org.email, org.name);
  await page.goto(`/turniere/${t.id}`);
  const knopf = page.getByTestId("druck-link");
  await expect(knopf).toBeVisible({ timeout: 30_000 });
  expect((await knopf.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(knopf).toHaveAttribute("href", `/turniere/${t.id}/druck`);
  // Längste erlaubte Namen (40 Zeichen), einmal ohne Leerzeichen: sie dürfen die SEITE am Handy nicht verbreitern
  const ids = await query<{ team_id: string }>("select team_id from tournament_teams where tournament_id = $1 order by team_id", [t.id]);
  const lang = ["W".repeat(40), "Sportfreunde Hinterhofkicker Essen West", "Donnerstagsrunde Altenessen Nord e. V.", "M".repeat(40)];
  for (const [i, r] of ids.entries()) await query("update teams set name = $2 where id = $1", [r.team_id, lang[i]]);
  await page.goto(`/turniere/${t.id}/druck`);
  // erst warten, bis Tabelle und Bracket sichtbar sind: vorher ist die Seite leer und die Breitenprüfung besteht ohne Inhalt
  await expect(page.getByTestId("druck-tabelle")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("druck-tabelle")).toContainText(lang[0]);
  await expect(page.getByTestId("druck-bracket-spiel").first()).toBeVisible();
  await expectCleanPhonePage(page, "Druckseite (Veranstalter)");
  // Im DRUCK (A4 quer, 277 mm = ca. 1047 CSS-Pixel) bleibt alles auf dem Blatt: nichts wird abgeschnitten oder nur scrollbar
  await page.setViewportSize({ width: 1047, height: 718 });
  await page.emulateMedia({ media: "print" });
  for (const id of ["druck-tabelle-rahmen", "druck-bracket"]) {
    const m = await page.getByTestId(id).evaluate((el) => ({ zuBreit: el.scrollWidth - el.clientWidth, overflow: getComputedStyle(el).overflowX }));
    expect(m.zuBreit, `${id} im Druck`).toBeLessThanOrEqual(0);
    expect(m.overflow, `${id} im Druck ohne Scrollbereich`).toBe("visible");
  }
  const gast = await phonePage(browser);
  await gast.goto(`/turniere/${t.id}`);
  await expect(gast.getByTestId("druck-link")).toHaveCount(0);
});

test("PRIVATES Turnier: ohne Token neutrale Seite ohne Teamnamen; mit gültigem Token und als Veranstalter die Tabelle", async ({ browser }) => {
  const { org, t, teams, token } = await seedPlan("dr3", true);
  const gast = await phonePage(browser);
  await gast.goto(`/turniere/${t.id}/druck`);
  await expect(gast.getByTestId("einladung-ungueltig")).toBeVisible();
  expect(await gast.content()).not.toContain(teams[0].name); // kein Existenz-Orakel, kein Inhalt
  await gast.goto(`/turniere/${t.id}/druck?t=falsch-${run}`);
  await expect(gast.getByTestId("einladung-ungueltig")).toBeVisible();
  await gast.goto(`/turniere/${t.id}/druck?t=${token}`);
  await expect(gast.getByTestId("druck-tabelle")).toContainText(teams[0].name);
  const veranst = await loginPhone(browser, org.email, org.name);
  await veranst.goto(`/turniere/${t.id}/druck`); // Veranstalter braucht keinen Token
  await expect(veranst.getByTestId("druck-tabelle")).toContainText(teams[1].name);
  await veranst.goto(`/turniere/${t.id}`);
  await expect(veranst.getByTestId("druck-link")).toHaveAttribute("href", `/turniere/${t.id}/druck`); // privat, Veranstalter: Link ohne Token nötig
  // eingeloggter FREMDER (kein Mitglied, kein Veranstalter) ohne Token: neutrale Seite, kein Teamname
  await seedUser("dr3x", "Fremder Dr3");
  const fremder = await loginPhone(browser, `dr3x-${run}@test.local`, "Fremder Dr3");
  await fremder.goto(`/turniere/${t.id}/druck`);
  await expect(fremder.getByTestId("einladung-ungueltig")).toBeVisible();
  expect(await fremder.content()).not.toContain(teams[0].name);
  // Captain eines angemeldeten Teams ohne Token: Mitglied-Regel, Tabelle sichtbar
  const captain = await loginPhone(browser, teams[0].captainEmail, "Captain Dr3");
  await captain.goto(`/turniere/${t.id}/druck`);
  await expect(captain.getByTestId("druck-tabelle")).toContainText(teams[1].name);
});

test("Turnier ohne Spielplan (Anmeldung läuft): Hinweis statt Tabelle", async ({ browser }) => {
  const org = await seedOrganizer("dr4");
  const t = await seedFreeTournament(org.id, "dr4", 4);
  const gast = await phonePage(browser);
  await gast.goto(`/turniere/${t.id}/druck`);
  await expect(gast.getByTestId("druck-noch-kein-plan")).toBeVisible();
  await expect(gast.getByTestId("druck-tabelle")).toHaveCount(0);
});
