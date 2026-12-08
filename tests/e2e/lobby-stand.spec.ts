import { expect, test, type Page } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { addParticipant, addTeamMember, closeContexts, closeTestDb, createTeam, futureLocal, matchIdFromUrl, newUser, run, seedUser, teamIdByName } from "./helpers";
import { query, seedCardProfile, seedCardReady, setPlatformSetting, userIdByEmail } from "./helpers-db";

// 013 M3 PR 5a: Lobby "Dein Stand" mit EINER Hauptaktion je Rolle (AC-30) und Hallenbetreiber namenfrei (AC-17, Backlog 216).
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await query("delete from venue_access where venue_id in (select id from venues where name like $1)", [`Stand-Halle %${run}`]);
  await closeTestDb();
});

// Ohne Ort ist „Spielort festlegen“ der nächste Schritt des Captains; Fälle zum Bereit-Knopf brauchen darum einen Ort
const halleSetzen = (matchId: string) => query("update matches set venue_text = 'Testhalle' where id = $1", [matchId]);

test("Ohne Spielort: Captain wird zum Spielort-Feld geführt, die Zeile widerspricht den Schritten nicht", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "lso");
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(`/lobby/${matchId}`);
  const stand = a.getByTestId("lobby-stand");
  await expect(stand).toHaveAttribute("data-aktion", "spielort", { timeout: 60_000 });
  await expect(a.getByTestId("lobby-stand-text")).toHaveText("Nächster Schritt: Spielort festlegen.");
  await expect(a.locator("main .btn-primary")).toHaveCount(1);
  await expect(a.locator('[data-testid="steps"] li[aria-current="step"]')).toContainText("Halle");
  await clickReady(a.getByTestId("lobby-stand-spielort"));
  await expect(a.locator("#spielort")).toBeInViewport();
  await expect(a.locator("#venue")).toBeFocused(); // Backlog 583: der Link führt ins Eingabefeld
  await expect(a.locator("#venue")).toBeInViewport();
  expect(await a.evaluate(() => document.querySelector("#venue")!.getBoundingClientRect().top - document.querySelector("body header.sticky")!.getBoundingClientRect().bottom), "Feld unter der Kopfzeile").toBeGreaterThanOrEqual(0);
  // im neuen Look ein eigener Knopf: auch er muss den Fokus mitnehmen (darum ein gewöhnlicher Link, ein Next-Link scrollt nur)
  await setPlatformSetting("look_start_enabled", true);
  try {
    await a.goto(`/lobby/${matchId}`);
    await clickReady(a.getByTestId("lobby-stand-spielort"));
    await expect(a.locator("#venue")).toBeFocused();
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});

test("Gast: Dein Stand führt zur Anmeldung, genau eine Hauptaktion", async ({ browser }) => {
  const { matchId } = await setupLobby(browser, "lsg");
  const gast = await (await browser.newContext()).newPage();
  await gast.goto(`/lobby/${matchId}`, { timeout: 90_000 });
  const stand = gast.getByTestId("lobby-stand");
  await expect(stand).toBeVisible({ timeout: 60_000 });
  await expect(stand).toHaveAttribute("data-aktion", "anmelden");
  await expect(stand.getByRole("link", { name: "Anmelden" })).toHaveAttribute("href", /\/anmelden\?next=/);
  await expect(gast.locator("main .btn-primary")).toHaveCount(1);
});

test("Captain (schon eingeteilt): Bereit machen ist die einzige Hauptaktion, danach keine", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "lsc");
  await halleSetzen(matchId);
  await a.goto(`/lobby/${matchId}`);
  const stand = a.getByTestId("lobby-stand");
  await expect(stand).toHaveAttribute("data-aktion", "bereit", { timeout: 60_000 });
  await expect(a.locator("main .btn-primary")).toHaveCount(1);
  await a.locator("main .btn-primary").click();
  await expect(stand).toHaveAttribute("data-aktion", "keine", { timeout: 60_000 }); // bereit: die Letzte Bestätigung geht erst, wenn das Team komplett bereit ist
  await expect(a.locator("main .btn-primary")).toHaveCount(0);
});

test("Hallenbetreiber sieht die Teilnehmer namenfrei, Mitspieler sehen Namen", async ({ browser }) => {
  const { b, matchId } = await setupLobby(browser, "lsh");
  await b.goto(`/lobby/${matchId}`); // beide Captains sind mit der Annahme eingeteilt
  await expect(b.getByTestId("participant-name")).toHaveCount(2, { timeout: 60_000 });
  // Nutzerentscheid C (neue Profile privat): der Captain des anderen Teams sieht nur den Namen ("name"), keine Profilfelder; die eigene Zeile bleibt "member" (src/lib/profil-felder.ts, Gruppe je Seite)
  await expect(b.getByTestId("participant-name").filter({ hasText: "Spieler lsha" })).toHaveAttribute("data-sicht", "name");
  await expect(b.getByTestId("participant-name").filter({ hasText: "Spieler lshb" })).toHaveAttribute("data-sicht", "member");

  const boss = await (await browser.newContext()).newPage();
  await newUser(boss, "lsb");
  const bossId = await userIdByEmail(`lsb-${run}@test.local`);
  const [h] = await query<{ id: string }>("insert into venues (name, city, manager_user_id) values ($1, 'Essen', $2) returning id", [`Stand-Halle A ${run}`, bossId]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [h.id, bossId]);
  await boss.goto(`/lobby/${matchId}`);
  const namen = boss.getByTestId("participant-name");
  await expect(namen).toHaveCount(2, { timeout: 60_000 });
  await expect(namen.first()).toHaveAttribute("data-sicht", "hall");
  await expect(namen.first()).toHaveText(/^Spieler \d$/);
  await expect(boss.locator("main")).not.toContainText("Spieler lsa");
  await expect(boss.locator("main")).not.toContainText("Spieler lsb");
});

/** Die Frist ist handlungsrelevant: ihr Zeitpunkt steht ohne Scrollen auf dem ersten Bildschirm (357). */
async function fristSichtbar(page: Page) {
  const box = await page.getByTestId("lobby-frist-kurz").boundingBox();
  expect(box, "Kurzzeile der Frist ist da").not.toBeNull();
  expect(box!.y + box!.height, "Frist liegt in der ersten Ansicht (390x844)").toBeLessThanOrEqual(844);
  await expect(page.getByTestId("lobby-frist-kurz")).toContainText("Frist: Bis ");
}

// Feste Aktionsleiste (Nachfolger 546): gibt es eine Hauptaktion, ist am Handy ENTWEDER der echte Knopf ganz frei ODER die Leiste sichtbar und unverdeckt, nie beides, nie keines.
const HANDYS = [{ width: 390, height: 844 }, { width: 360, height: 740 }];

/** Lage am aktuellen Scrollstand: wie viele Hauptknöpfe, steht einer (bzw. das Spielort-Feld) ganz frei, ist die Leiste unverdeckt. */
const lage = (page: Page, spielort: boolean) =>
  page.evaluate((ort) => {
    const nav = [...document.querySelectorAll("nav")].filter((n) => !n.hasAttribute("data-lobby-leiste") && getComputedStyle(n).position === "fixed" && n.getClientRects().length > 0 && n.getBoundingClientRect().bottom >= innerHeight - 1);
    const teile = nav.flatMap((n) => [n, ...n.querySelectorAll("*")]).filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height > 1);
    const unten = Math.min(innerHeight, ...teile.map((e) => e.getBoundingClientRect().top));
    const oben = document.querySelector("body header.sticky")?.getBoundingClientRect().bottom ?? 0;
    const da = (auswahl: string) => [...document.querySelectorAll<HTMLElement>(auswahl)].filter((e) => !e.closest("[data-lobby-leiste]") && e.checkVisibility());
    const trifft = (el: Element, y: number) => el.contains(document.elementFromPoint(el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2, y));
    const frei = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.height > unten - oben) return r.top >= oben - 1 && r.top < (oben + unten) / 2;
      return r.top >= oben - 1 && r.bottom <= unten + 1 && trifft(el, r.top + r.height / 2) && trifft(el, r.bottom - 4);
    };
    const knoepfe = da("main .lk-btn-haupt, main .btn-primary").filter((e) => !e.closest('aside[aria-label="App installieren"]'));
    const ziele = ort ? [...knoepfe, ...da("#spielort, #spielort select")] : knoepfe;
    const leiste = document.querySelector("[data-lobby-leiste] > *");
    const r = leiste?.getBoundingClientRect();
    return {
      knoepfe: knoepfe.length,
      echt: ziele.some(frei),
      leiste: Boolean(leiste && leiste.getClientRects().length > 0),
      leisteFrei: Boolean(leiste && r && r.height >= 44 && r.bottom <= unten + 1 && trifft(leiste, r.top + r.height / 2) && trifft(leiste, r.bottom - 4)),
      quer: document.documentElement.scrollWidth <= window.innerWidth,
    };
  }, spielort);

/** Prüft die geladene Lobby bei beiden Handygrößen, mit und ohne Installationshinweis; ein Tipp auf die Leiste bringt den echten Knopf frei und in den Fokus. */
async function pruefeLeiste(page: Page, url: string, aktion: string) {
  const spielort = aktion === "spielort";
  for (const handy of HANDYS) {
    for (const hinweis of [false, true]) {
      const fall = `${aktion} ${handy.width}x${handy.height}${hinweis ? " mit Hinweis" : ""}`;
      await page.setViewportSize(handy);
      if (hinweis) {
        // Der Installationshinweis erscheint erst beim zweiten Besuch (Backlog 378): wie ein Nutzer ein zweites Mal kommen, in einem neuen Tab desselben Browsers (ohne Speicherschlüssel zu setzen)
        const zweiter = await page.context().newPage();
        await zweiter.setViewportSize(handy); // die Leiste (und ihre Marke) gibt es nur am Handy
        await zweiter.goto(url);
        // erst nach der Hydration zählt der Besuch (der Zähler läuft im Browser); die Marke trägt das Attribut erst dann
        await expect(zweiter.getByTestId("lobby-leiste-marke"), `${fall}: zweiter Besuch (hydriert)`).toHaveAttribute("data-hauptknoepfe", /^[0-9]+$/, { timeout: 60_000 });
        await zweiter.close();
      }
      await page.goto(url);
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await expect(page.getByTestId("lobby-stand"), fall).toHaveAttribute("data-aktion", aktion, { timeout: 60_000 });
      // genau EIN Hauptknopf je Zustand (die Leiste wählt ihr Ziel danach); das Attribut steht erst nach der Hydration
      await expect(page.getByTestId("lobby-leiste-marke"), `${fall}: genau ein Hauptknopf`).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });
      if (hinweis) {
        await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })));
        await expect(page.locator('aside[aria-label="App installieren"]'), fall).toHaveCount(1);
        await expect(page.locator('aside[aria-label="App installieren"]'), `${fall}: Hinweis tritt zurück`).toBeHidden();
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(async () => { const l = await lage(page, spielort); return l.echt !== l.leiste && (!l.leiste || l.leisteFrei); }, { message: `${fall}: echter Knopf ODER unverdeckte Leiste` }).toBe(true);
      const l = await lage(page, spielort);
      console.log(`[leiste] ${fall} ${JSON.stringify(l)}`);
      expect(l.knoepfe, fall).toBe(1);
      expect(l.quer, `${fall}: kein seitliches Scrollen`).toBe(true);
      if (!l.leiste || aktion === "anmelden" || aktion === "spielseite") continue;
      await clickReady(page.locator("[data-lobby-leiste] button"));
      await expect.poll(async () => { const n = await lage(page, spielort); return n.echt && !n.leiste; }, { message: `${fall}: nach dem Tipp steht der echte Knopf frei` }).toBe(true);
      const fokus = await page.evaluate((ort) => {
        const a = document.activeElement;
        const ziel = document.querySelector(ort ? "#spielort" : "main .btn-primary:not(aside .btn-primary), main .lk-btn-haupt");
        return Boolean(a && ziel && a !== document.body && (ziel.contains(a) || a === ziel || ziel.closest("form, section, .card")?.contains(a)));
      }, spielort);
      expect(fokus, `${fall}: Fokus beim echten Knopf`).toBe(true);
      // „Anstoß“ ist noch leer: der Fokus gehört ins Feld, nicht auf „Vorschlag machen“
      if (aktion === "vorschlagen") await expect(page.locator("#opt-start"), `${fall}: Fokus im leeren Pflichtfeld`).toBeFocused();
      // das fokussierte Element steht unterhalb der festen Kopfzeile und über der Navigation (Erstnutzer: Häkchen lag unter dem Logo)
      const grenzen = () =>
        page.evaluate(() => {
          const r = document.activeElement!.getBoundingClientRect();
          // untere Navigation samt ihrem erhöhten Mittelknopf
          const navi = [...document.querySelectorAll("nav")].filter((n) => getComputedStyle(n).position === "fixed" && n.getClientRects().length > 0 && n.getBoundingClientRect().bottom >= window.innerHeight - 1 && !n.hasAttribute("data-lobby-leiste"));
          const kanten = navi.flatMap((n) => [n, ...n.querySelectorAll("*")]).filter((x) => x.getBoundingClientRect().height > 1).map((x) => x.getBoundingClientRect().top);
          return { obenFrei: r.top - (document.querySelector("body header.sticky")?.getBoundingClientRect().bottom ?? 0), untenFrei: Math.min(window.innerHeight, ...kanten) - r.bottom };
        });
      // gepollt: das Hinführen scrollt weich
      await expect.poll(async () => (await grenzen()).obenFrei, { message: `${fall}: Ziel unterhalb der Kopfzeile` }).toBeGreaterThanOrEqual(0);
      await expect.poll(async () => (await grenzen()).untenFrei, { message: `${fall}: Ziel über der unteren Navigation` }).toBeGreaterThanOrEqual(0);
    }
  }
}

/** Beide Darstellungen; der Look-Schalter geht erst nach dem Anlegen an (die Willkommen-Helfer bedienen den bisherigen) und im finally wieder aus. */
async function beideAnsichten(page: Page, url: string, aktion: string) {
  try {
    for (const look of [false, true]) {
      await setPlatformSetting("look_start_enabled", look);
      await pruefeLeiste(page, url, aktion);
    }
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
}

// Hauptaktion in der ersten Ansicht auf 390 px erreichbar (echter Knopf oder Leiste), keine Karte in der Karte, kein Überlauf, an LANGEN Namen gemessen.
async function ersteAnsicht(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await expect.poll(async () => { const l = await lage(page, false); return l.echt !== l.leiste && (!l.leiste || l.leisteFrei); }, { message: "echter Knopf ODER unverdeckte Leiste" }).toBe(true);
  expect(await page.locator("main .card .card").count(), "keine Karte in der Karte").toBe(0);
  expect(await page.locator("main .card div.rounded-lg.border").count(), "kein Rahmen um Zeilen in der Karte").toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "kein seitliches Scrollen").toBe(true);
}

for (const look of [false, true]) {
test(`Handy 390 mit langen Namen${look ? " (neuer Look)" : ""}: Bereit machen und Letzte Bestätigung sind in der ersten Ansicht erreichbar`, async ({ browser }) => {
  const { a, matchId, nameA, nameB } = await setupLobby(browser, look ? "lfl" : "lfx");
  // Schalter erst nach dem Anlegen (die Willkommen-Helfer bedienen den bisherigen Look) und im finally wieder aus
  await setPlatformSetting("look_start_enabled", look);
  try {
  const [teamA, teamB] = [await teamIdByName(nameA), await teamIdByName(nameB)];
  // lange Teamnamen wie in den Seed-Daten des Impeccable-Laufs (Kontrast Heim ... mit Laufnummer)
  await query("update teams set name = name || ' Sehr Langer Vereinsname Fuer Den Handytest' where id = any($1)", [[teamA, teamB]]);
  await halleSetzen(matchId);
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "bereit", { timeout: 60_000 });
  await ersteAnsicht(a);
  await fristSichtbar(a);

  // beide Teams komplett bereit (je 4): der Captain bestätigt, die Hauptaktion ist die Letzte Bestätigung und steht ebenfalls oben
  for (const [team, tag] of [[teamA, "fa"], [teamB, "fb"]] as const) {
    for (let i = 1; i <= 3; i++) {
      const id = await seedUser(`lfix${look ? "l" : ""}${tag}${i}`);
      await addTeamMember(team, id);
      await addParticipant(matchId, id, team, true);
    }
  }
  await query("update match_participants set ready_at = now() where match_id = $1 and ready_at is null", [matchId]);
  await a.reload();
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "final", { timeout: 60_000 });
  await ersteAnsicht(a);
  await fristSichtbar(a);
  await expect(a.locator("main .btn-primary").first()).toContainText(/bestätigen|zusagen|Bestätigung/i);
  await expect(a.locator("[data-lobbyseite]")).toHaveCount(look ? 1 : 0);
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});
}

test("Leiste, Zahlungen AUS: Spielort, Anmelden, Bereit, Beitreten, Spielseite; ohne Hauptaktion keine Leiste", async ({ browser }) => {
  test.setTimeout(600_000);
  await setPlatformSetting("payments_enabled", false);
  const { a, matchId, nameA } = await setupLobby(browser, "lla");
  const url = `/lobby/${matchId}`;
  const gast = await (await browser.newContext()).newPage();
  const mit = await (await browser.newContext()).newPage();
  await newUser(mit, "llm");
  await addTeamMember(await teamIdByName(nameA), await userIdByEmail(`llm-${run}@test.local`));

  await beideAnsichten(a, url, "spielort");
  await halleSetzen(matchId);
  await beideAnsichten(gast, url, "anmelden");
  await beideAnsichten(a, url, "bereit");
  await beideAnsichten(mit, url, "beitreten");

  // ohne Hauptaktion: keine Leiste, und der Installationshinweis bleibt stehen
  await query("update match_participants set ready_at = now() where match_id = $1", [matchId]);
  await a.setViewportSize(HANDYS[0]);
  await a.goto(url);
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "keine", { timeout: 60_000 });
  await expect(a.getByTestId("lobby-leiste-marke")).toHaveCount(0);
  await expect(a.locator("[data-lobby-leiste]")).toHaveCount(0);

  await query("update matches set starts_at = now() - interval '3 hours' where id = $1", [matchId]);
  await beideAnsichten(a, url, "spielseite");
});

test("Leiste, Zahlungen AUS: Herausforderung annehmen, Uhrzeit vorschlagen und abstimmen", async ({ browser }) => {
  test.setTimeout(600_000);
  await setPlatformSetting("payments_enabled", false);
  await query("update matchmaking_queue set status = 'cancelled' where status = 'waiting'");
  await query("insert into venues (name, city, address) select 'Stand-Halle Wahl ' || g || ' ' || $1, 'Gelsenkirchen', 'Teststraße ' || g from generate_series(1, 3) g", [run]);
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await newUser(a, "llha");
  await newUser(b, "llhb");
  const nameA = `Leiste A ${run}`;
  await createTeam(a, nameA);
  const slugA = new URL(a.url()).pathname;
  await createTeam(b, `Leiste B ${run}`);
  await a.goto("/matchmaking");
  await a.waitForLoadState("networkidle");
  await a.getByLabel(/^Zeitfenster 1/).fill(futureLocal(3).slice(0, 10));
  await a.getByLabel(/^Von/).first().fill("18:00");
  await a.getByLabel(/^Bis/).first().fill("21:00");
  await clickReady(a.getByRole("button", { name: "Spiel anbieten", exact: true }));
  await expect(a).toHaveURL(/\/lobby\/offen\//, { timeout: 30_000 });
  await b.goto(slugA);
  await clickReady(b.getByRole("button", { name: `${nameA} herausfordern` }));
  await expect(b).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const url = `/lobby/${matchIdFromUrl(b.url())}`;

  await beideAnsichten(a, url, "annehmen");
  await a.setViewportSize({ width: 1280, height: 800 });
  await a.goto(url);
  await clickReady(a.getByTestId("challenge-panel").getByRole("button", { name: "Herausforderung annehmen" }));
  await expect(a.getByTestId("scheduling")).toBeVisible({ timeout: 30_000 });
  await beideAnsichten(b, url, "vorschlagen");
  // B schlägt einen Termin vor: für A ist jetzt das Abstimmen der nächste Schritt
  await b.setViewportSize({ width: 1280, height: 800 });
  await b.goto(url);
  await expect(b.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 }); // hydriert
  // je nach Hallenzeiten eine Auswahlliste oder ein Datumsfeld
  const anstoss = b.getByLabel("Anstoß (deutsche Zeit)");
  if ((await anstoss.evaluate((el) => el.tagName)) === "SELECT") await anstoss.selectOption({ label: "19:15 Uhr" });
  else await anstoss.fill(futureLocal(3, "19:15"));
  await clickReady(b.getByRole("button", { name: "Vorschlag machen" }));
  await expect.poll(async () => (await query("select 1 from match_options where match_id = $1 and proposed_by_team is not null", [url.split("/").pop()])).length).toBe(1);
  await beideAnsichten(a, url, "abstimmen");
});

test("Leiste, Zahlungen AN: Karte, Bereit und Letzte Bestätigung", async ({ browser }) => {
  test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
  test.setTimeout(600_000);
  const { a, matchId, nameA, nameB } = await setupLobby(browser, "llp");
  const url = `/lobby/${matchId}`;
  await halleSetzen(matchId);
  await query("update matches set price_cents = 8000, cost_cents = 8000 where id = $1", [matchId]);
  try {
    await setPlatformSetting("payments_enabled", true);
    await setPlatformSetting("card_payments_enabled", true);
    await beideAnsichten(a, url, "karte");

    const captain = await userIdByEmail(`llpa-${run}@test.local`);
    await seedCardProfile(captain);
    await seedCardReady(matchId, captain);
    await beideAnsichten(a, url, "bereit");

    for (const [team, tag] of [[await teamIdByName(nameA), "pa"], [await teamIdByName(nameB), "pb"]] as const) {
      for (let i = 1; i <= 3; i++) {
        const id = await seedUser(`llp${tag}${i}`);
        await addTeamMember(team, id);
        await addParticipant(matchId, id, team, true);
        await seedCardReady(matchId, id);
      }
    }
    await query("update match_participants set ready_at = now(), card_status = 'card_ready' where match_id = $1", [matchId]);
    await beideAnsichten(a, url, "final");
  } finally {
    await setPlatformSetting("payments_enabled", false);
    await setPlatformSetting("card_payments_enabled", false);
  }
});

// Privatspiel: der Veranstalter sieht zusätzlich das Feld „Halle und Termin“; sein Speichern-Knopf darf die Hauptaktion nicht verdoppeln (sonst bliebe die Leiste weg)
test("Leiste, Privatspiel des Veranstalters: Spielort und Bereit haben genau einen Hauptknopf", async ({ browser }) => {
  test.setTimeout(600_000);
  await setPlatformSetting("payments_enabled", false);
  const { a, matchId } = await setupLobby(browser, "llv");
  const url = `/lobby/${matchId}`;
  await query("update matches set kind = 'private' where id = $1", [matchId]);
  await a.goto(url);
  await expect(a.getByTestId("private-hall")).toHaveAttribute("data-zustand", "steht", { timeout: 60_000 });
  await beideAnsichten(a, url, "spielort");
  await halleSetzen(matchId);
  await beideAnsichten(a, url, "bereit");
});

// Befunde aus dem Erstnutzer-Test: die Leiste ist mit Tab erreichbar und auslösbar, und am Seitenende verdeckt sie keinen Link der Fußzeile
for (const look of [false, true]) {
test(`Leiste${look ? " (neuer Look)" : ""}: Tab erreicht sie, Enter führt zum Knopf; am Seitenende bleiben die Fußzeilen-Links frei`, async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  const { a, matchId } = await setupLobby(browser, look ? "llu" : "llt");
  await halleSetzen(matchId);
  await setPlatformSetting("look_start_enabled", look);
  try {
  await a.setViewportSize(HANDYS[1]);
  await a.goto(`/lobby/${matchId}`);
  await a.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await expect(a.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });

  await a.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(a.locator("[data-lobby-leiste]")).toBeVisible();
  const verdeckt = await a.evaluate(() => {
    const oben = document.querySelector("[data-lobby-leiste]")!.getBoundingClientRect().top;
    return [...document.querySelectorAll("footer a, [data-look-fuss] a")].filter((l) => l.getClientRects().length > 0 && l.getBoundingClientRect().bottom > oben + 1).map((l) => l.textContent);
  });
  expect(verdeckt, "Fußzeilen-Links unter der Leiste").toEqual([]);

  await a.evaluate(() => window.scrollTo(0, 0));
  const aufLeiste = () => a.evaluate(() => Boolean(document.activeElement?.closest("[data-lobby-leiste]")));
  let erreicht = false;
  for (let i = 0; i < 80 && !erreicht; i++) {
    await a.keyboard.press("Tab");
    await a.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // die Leiste prüft je Bild
    erreicht = await aufLeiste();
  }
  expect(erreicht, "Tab erreicht die Leiste").toBe(true);
  await a.waitForTimeout(500);
  expect(await aufLeiste(), "die Leiste verschwindet nicht unter dem Fokus").toBe(true);
  await a.keyboard.press("Enter");
  await expect.poll(() => a.evaluate(() => document.activeElement?.textContent ?? "")).toContain("Ich bin bereit");
  await expect(a.locator("[data-lobby-leiste]")).toHaveCount(0);
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});
}

// Erstnutzer: die Überschrift des Abschnitts lag schon unter der Kopfzeile, das Ortsfeld darunter war frei, und die Leiste stand trotzdem da
test("Leiste, Spielort: steht das Ortsfeld frei unter der Kopfzeile, ist die Leiste weg", async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  const { a, matchId } = await setupLobby(browser, "llo");
  await a.setViewportSize({ width: 360, height: 740 });
  await a.goto(`/lobby/${matchId}`);
  await a.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await expect(a.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });
  const leiste = a.locator("[data-lobby-leiste]");
  await a.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(leiste).toHaveCount(1);
  const lage = await a.evaluate(() => {
    const kopf = document.querySelector("body header.sticky")!.getBoundingClientRect().bottom;
    window.scrollBy({ top: document.querySelector("#spielort select")!.getBoundingClientRect().top - kopf - 4, behavior: "instant" });
    return { abschnitt: document.querySelector("#spielort")!.getBoundingClientRect().top - kopf, feld: document.querySelector("#spielort select")!.getBoundingClientRect().top - kopf };
  });
  expect(lage.abschnitt, "Aufbau des Falls: der Abschnitt beginnt über der Kopfzeile").toBeLessThan(0);
  expect(lage.feld, "Aufbau des Falls: das Feld steht frei darunter").toBeGreaterThanOrEqual(0);
  await expect(leiste).toHaveCount(0);
});

// Gescrollter Stand (Delta-Review PR1): unter der Kopfzeile abgeschnittene Ziele. Das Spielort-Feld ist kein Knopf: ragt nur sein Innenabstand ins Bild, steht die Leiste und führt hin.
// Ein echter Hauptknopf, der halb unter der Kopfzeile steht, ist zu sehen und zu bedienen: dann keine Leiste (nie beides).
test("Leiste, gescrollt: Spielort-Karte halb unter der Kopfzeile = Leiste; Hauptknopf halb unter der Kopfzeile = keine Leiste", async ({ browser }) => {
  test.setTimeout(600_000);
  await setPlatformSetting("payments_enabled", false);
  const { a, matchId } = await setupLobby(browser, "llg");
  const url = `/lobby/${matchId}`;
  await a.setViewportSize({ width: 390, height: 844 });
  const bereit = async (aktion: string) => {
    await a.goto(url);
    await a.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", aktion, { timeout: 60_000 });
    await expect(a.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });
  };
  // 1) Spielort: den Abschnitt so scrollen, dass nur sein unterer Innenabstand unter der Kopfzeile zu sehen ist
  await bereit("spielort");
  const feld = await a.evaluate(() => {
    const kopf = document.querySelector("body header.sticky")!.getBoundingClientRect().bottom;
    const abschnitt = document.querySelector("#spielort")!;
    window.scrollBy({ top: abschnitt.getBoundingClientRect().bottom - kopf - 6, behavior: "instant" });
    const r = abschnitt.getBoundingClientRect();
    const i = document.querySelector("#spielort select")!.getBoundingClientRect();
    return { kopf, abschnittUnten: r.bottom, abschnittOben: r.top, feldUnten: i.bottom };
  });
  expect(feld.abschnittOben, "Aufbau: der Abschnitt beginnt über der Kopfzeile").toBeLessThan(feld.kopf);
  expect(feld.feldUnten, "Aufbau: das Feld selbst liegt schon unter der Kopfzeile verschwunden").toBeLessThanOrEqual(feld.kopf + 1);
  await expect(a.locator("[data-lobby-leiste]"), "Spielort halb unter der Kopfzeile: die Leiste steht").toHaveCount(1);
  // ab hier als Privatspiel (der Hauptknopf-Fall bleibt unverändert); das Privatspiel ohne Halle prüft der Test „Leiste, Privatspiel des Veranstalters“ weiter oben (dort ist das Feld im Panel eingeklappt; mit abgesagter Halle gibt es keine Hauptaktion und damit keine Leiste)
  await query("update matches set kind = 'private' where id = $1", [matchId]);
  // 2) Hauptknopf: nach dem Setzen der Halle ist „Bereit machen“ der echte Hauptknopf; halb unter der Kopfzeile = keine Leiste
  await halleSetzen(matchId);
  await bereit("bereit");
  const zweiBilder = () => a.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // die Leiste prüft je Bild
  const knopfLage = () => a.evaluate(() => {
    const kopf = document.querySelector("body header.sticky")!.getBoundingClientRect().bottom;
    const k = [...document.querySelectorAll<HTMLElement>("main .lk-btn-haupt, main .btn-primary")].find((e) => !e.closest("[data-lobby-leiste]") && e.checkVisibility())!;
    const r = k.getBoundingClientRect();
    return { kopf, oben: r.top, unten: r.bottom, hoehe: r.height };
  });
  // erst ganz über die Kopfzeile hinaus scrollen: der Knopf ist nicht zu sehen, die Leiste STEHT (Ausgangslage, sonst bewiese „keine Leiste“ nichts)
  let l = await knopfLage();
  await a.evaluate((d) => window.scrollBy({ top: d, behavior: "instant" }), l.unten - l.kopf + 40);
  await zweiBilder();
  await expect(a.locator("[data-lobby-leiste]"), "Ausgangslage: Knopf über der Kopfzeile, die Leiste steht").toHaveCount(1);
  // dann zurück, bis der Knopf halb unter der Kopfzeile steht
  l = await knopfLage();
  await a.evaluate((d) => window.scrollBy({ top: d, behavior: "instant" }), l.oben - l.kopf + l.hoehe / 2);
  await zweiBilder();
  l = await knopfLage();
  expect(l.oben, "Aufbau: der Knopf beginnt über der Kopfzeile").toBeLessThan(l.kopf);
  expect(l.unten, "Aufbau: sein unterer Teil ist zu sehen").toBeGreaterThan(l.kopf + 4);
  await expect(a.locator("[data-lobby-leiste]"), "Hauptknopf halb unter der Kopfzeile: keine Leiste").toHaveCount(0);
});
