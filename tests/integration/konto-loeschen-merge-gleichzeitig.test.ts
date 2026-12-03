import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { notifications, teamMembers, teams, users } from "@/db/schema";
import { deleteAccount } from "@/server/account";
import { mergeTeams } from "@/server/admin";
import { leaveTeam, removeMember } from "@/server/team-admin";
import { createTournament, registerTeam, setOrganizer } from "@/server/tournaments";
import { DomainError } from "@/server/teams";
import { cleanup, makeMatch, makeTeam, makeUser, tokenOf } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// Backlog 405: "Konto löschen" (löscht team_members ohne Teamsperre, archiviert Teams) gegen "Teams zusammenführen" (sperrt Team -> Spiele). Gleichzeitigkeit ohne feste Zeiten:
// Promise.all in mehreren Runden. Belegt werden: Verklemmung (40P01), rohe Datenbankfehler, hängengebliebene Mitgliedschaft eines gelöschten Kontos (ein Mitgliedseintrag, der erst NACH dem Löschen
// im Zielteam entsteht). Fachliche Abweisungen (DomainError) sind erlaubt.
afterAll(cleanup);

const ROH = /deadlock|40P01|verklemm|could not serialize|violates|syntax|relation|column/i;
const meldung = (e: unknown): string => {
  const x = e as { message?: string; cause?: unknown };
  return `${x?.message ?? e} ${x?.cause ? meldung(x.cause) : ""}`;
};
const fachlich = (r: PromiseSettledResult<unknown>) => r.status === "fulfilled" || r.reason instanceof DomainError;

describe("Backlog 405: Konto löschen gegen Teams zusammenführen", () => {
  it("gleichzeitig, mehrere Runden: keine Verklemmung, kein roher Fehler, keine Mitgliedschaft eines gelöschten Kontos", async () => {
    const admin = await makeUser("k405-admin", "admin");
    const roh: string[] = [];
    const reste: string[] = [];
    for (let runde = 0; runde < 36; runde++) {
      const variante = runde % 3; // 0: einziger Admin mit offenem Spiel (die Löschung wird fachlich abgewiesen, geprüft: kein Zyklus, kein roher Fehler); 1: einfaches Mitglied (Team mit weiterem Admin); 2: einziger Admin OHNE Spiel (das Team wird archiviert)
      // Heim-Team mit dem Konto als einzigem Admin (mit Spiel), zweites Team als Ziel der Zusammenführung
      const m = await makeMatch({ hoursAhead: 96 });
      let opfer = m.adminA; // Variante 0: einziges Mitglied (Admin) des Heim-Teams, nimmt am offenen Spiel teil
      if (variante === 1) {
        opfer = await makeUser(`k405-m${runde}`);
        await db.insert(teamMembers).values({ teamId: m.home.id, userId: opfer.id, role: "player" });
      }
      let quellId = m.home.id;
      if (variante === 2) {
        opfer = await makeUser(`k405-a${runde}`);
        quellId = (await makeTeam(opfer.id, `Allein ${runde}`)).id; // eigenes Team, einziges Mitglied, kein Spiel
      }
      const ziel = await makeTeam((await makeUser(`k405-z${runde}`)).id, `Ziel ${runde}`);
      const res = await Promise.allSettled([deleteAccount(opfer.id), mergeTeams(admin.id, quellId, ziel.id)]);
      for (const r of res) {
        if (r.status === "rejected" && ROH.test(meldung(r.reason))) roh.push(`Runde ${runde}: ${meldung(r.reason).replace(/\s+/g, " ").slice(-160)}`);
        else if (!fachlich(r)) roh.push(`Runde ${runde}: unerwartet ${String((r as PromiseRejectedResult).reason)}`);
      }
      // gelöscht (anonymisiert)? dann darf es in KEINEM Team noch eine Mitgliedschaft geben
      const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, opfer.id));
      if (/^geloescht-/.test(u.email)) {
        const rest = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, opfer.id));
        if (rest.length > 0) reste.push(`Runde ${runde}: Mitgliedschaft nach Löschung (${rest.length})`);
      }
      // Team-Zustand: die Quelle ist weg oder archiviert, nie mit "verwaisten" Mitgliedern
      const quelle = await db.select({ id: teams.id, archived: teams.archivedAt }).from(teams).where(eq(teams.id, quellId));
      if (quelle.length > 0) {
        const mitglieder = await db.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, quellId), inArray(teamMembers.userId, [opfer.id])));
        if (/^geloescht-/.test(u.email) && mitglieder.length > 0) reste.push(`Runde ${runde}: Quelle enthält gelöschtes Konto`);
      }
    }

    expect(roh, `rohe Fehler / Verklemmungen: ${roh.join(" | ")}`).toEqual([]);
    expect(reste, `hängengebliebene Mitgliedschaften: ${reste.join(" | ")}`).toEqual([]);
  }, 180_000);
});

// Feste Verschränkung statt Zufall: die Sperre auf der Mitgliedszeile des Kontos hält BEIDE Vorgänge an der Stelle fest, an der sie die Zeile löschen wollen; erst dann wird sie freigegeben.
// Das Konto wird in dieser Reihenfolge zuerst gelöscht (wer zuerst wartet, bekommt die Sperre zuerst), die Zusammenführung hat das Mitglied zu diesem Zeitpunkt schon in das Zielteam kopiert (ihr Einfügen ist noch nicht sichtbar).
describe("Backlog 405: feste Verschränkung (Löschen zuerst, Zusammenführung hat das Mitglied schon kopiert)", () => {
  it("nach beiden Vorgängen gibt es keine Mitgliedschaft des gelöschten Kontos (weder im Quell- noch im Zielteam)", async () => {
    const admin = await makeUser("k405v-admin", "admin");
    const m = await makeMatch({ hoursAhead: 96 });
    const opfer = await makeUser("k405v-opfer");
    await db.insert(teamMembers).values({ teamId: m.home.id, userId: opfer.id, role: "player" });
    const ziel = await makeTeam((await makeUser("k405v-ziel")).id, "Ziel fest");

    let halterPid = 0;
    // zählt NUR Vorgänge, die an der Sperre des eigenen Halters hängen (direkt oder über eine Kette: Zusammenführung wartet auf das Löschen, das auf den Halter wartet), nicht alle Wartenden der Datenbank
    const warten = async (n: number) => {
      for (let i = 0; i < 200; i++) {
        const r = await db.execute(sql`
          with recursive kette(pid) as (
            select pid from pg_stat_activity where ${halterPid} = any(pg_blocking_pids(pid))
            union
            select a.pid from pg_stat_activity a join kette k on k.pid = any(pg_blocking_pids(a.pid))
          ) select count(*)::int as n from kette`);
        if (((r.rows[0] as { n: number }).n ?? 0) >= n) return;
        await new Promise((res) => setTimeout(res, 25));
      }
      throw new Error(`es warten nicht ${n} Vorgänge an der Sperre des Halters`);
    };
    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    const halter = db.transaction(async (tx) => {
      halterPid = ((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid;
      await tx.select().from(teamMembers).where(and(eq(teamMembers.userId, opfer.id), eq(teamMembers.teamId, m.home.id))).for("update");
      gesperrt();
      await frei;
    });
    await istGesperrt;
    const loeschen = deleteAccount(opfer.id).then(() => "ok", (e) => e);
    await warten(1);
    const zusammen = mergeTeams(admin.id, m.home.id, ziel.id).then(() => "ok", (e) => e);
    await warten(2);
    freigeben();
    await halter;
    const [a, b] = await Promise.all([loeschen, zusammen]);
    for (const r of [a, b]) if (r !== "ok") expect(r instanceof DomainError, `unerwartet: ${meldung(r)}`).toBe(true);
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, opfer.id));
    if (/^geloescht-/.test(u.email)) {
      const rest = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, opfer.id));
      expect(rest, `gelöschtes Konto ist noch Mitglied in ${rest.length} Team(s) (Löschen: ${meldung(a)}, Zusammenführen: ${meldung(b)})`).toEqual([]);
    }
  }, 60_000);
});

// Backlog 405, Fortsetzung: die Teamsperre in deleteAccount steht VOR der Nutzerzeile (Team -> Nutzer wie leaveTeam/removeMember, die das Team halten und danach die Nutzerzeile für die Benachrichtigung brauchen).
// Zufalls-Läufe (Promise.all) gegen leaveTeam, removeMember und registerTeam (Turnier -> Team FOR SHARE): keine Verklemmung, kein roher Fehler, nie ein gelöschtes Konto als Mitglied.
describe("Backlog 405: Konto löschen gegen leaveTeam, removeMember und registerTeam", () => {
  const pruefen = async (res: PromiseSettledResult<unknown>[], runde: string, roh: string[]) => {
    for (const r of res) {
      if (r.status === "rejected" && (ROH.test(meldung(r.reason)) || !(r.reason instanceof DomainError))) roh.push(`${runde}: ${meldung(r.reason).replace(/\s+/g, " ").slice(-170)}`);
    }
  };
  const keinGeloeschtesMitglied = async (userId: string, runde: string, reste: string[]) => {
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
    if (!/^geloescht-/.test(u.email)) return;
    const rest = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId));
    if (rest.length > 0) reste.push(`${runde}: gelöschtes Konto noch Mitglied (${rest.length})`);
  };

  it("deleteAccount gegen leaveTeam und removeMember desselben Mitglieds (Team-Captain entfernt, Mitglied verlässt, Konto wird gelöscht)", async () => {
    const roh: string[] = [];
    const reste: string[] = [];
    for (let runde = 0; runde < 24; runde++) {
      const captain = await makeUser(`k405l-c${runde}`);
      const team = await makeTeam(captain.id, `Leave ${runde}`);
      const mitglied = await makeUser(`k405l-m${runde}`);
      await db.insert(teamMembers).values({ teamId: team.id, userId: mitglied.id, role: "player" });
      const gegen = runde % 2 === 0 ? () => leaveTeam(mitglied.id, team.id) : () => removeMember(captain.id, team.id, mitglied.id);
      const res = await Promise.allSettled([deleteAccount(mitglied.id), gegen()]);
      await pruefen(res, `Runde ${runde}`, roh);
      await keinGeloeschtesMitglied(mitglied.id, `Runde ${runde}`, reste);
    }
    expect(roh, `rohe Fehler / Verklemmungen: ${roh.join(" | ")}`).toEqual([]);
    expect(reste, reste.join(" | ")).toEqual([]);
  }, 180_000);

  it("deleteAccount eines Teammitglieds gegen registerTeam des Captains (Turnier -> Team FOR SHARE)", async () => {
    const roh: string[] = [];
    const reste: string[] = [];
    const orga = await makeUser("k405r-org");
    const admin = await makeUser("k405r-admin", "admin");
    await setOrganizer(admin.id, orga.id, true);
    for (let runde = 0; runde < 12; runde++) {
      const t0 = Date.now();
      const t = await createTournament(orga.id, { name: `Reg ${runde}`, city: "Essen", startsAt: new Date(t0 + 5 * 86_400_000), registrationDeadline: new Date(t0 + 3 * 86_400_000), maxTeams: 4, durationMin: 120, hourlyCents: 0 } as never);
      const captain = await makeUser(`k405r-c${runde}`);
      const team = await makeTeam(captain.id, `Reg Team ${runde}`);
      await fuelleTeam(team.id);
      const mitglied = await makeUser(`k405r-m${runde}`);
      await db.insert(teamMembers).values({ teamId: team.id, userId: mitglied.id, role: "player" });
      const res = await Promise.allSettled([deleteAccount(mitglied.id), registerTeam(captain.id, t.id, team.id, await tokenOf(t.id))]);
      await pruefen(res, `Runde ${runde}`, roh);
      await keinGeloeschtesMitglied(mitglied.id, `Runde ${runde}`, reste);
    }
    expect(roh, `rohe Fehler / Verklemmungen: ${roh.join(" | ")}`).toEqual([]);
    expect(reste, reste.join(" | ")).toEqual([]);
  }, 180_000);
});

describe("Backlog 405: Team-Sperre ohne Warten (unter der Turniersperre nie blockierend)", () => {
  it("ist die Team-Zeile besetzt, bricht die Löschung SOFORT mit freundlicher Meldung ab; Konto und Mitgliedschaft bleiben unverändert", async () => {
    const captain = await makeUser("k405n-c");
    const team = await makeTeam(captain.id, "Besetzt");
    const mitglied = await makeUser("k405n-m");
    await db.insert(teamMembers).values({ teamId: team.id, userId: mitglied.id, role: "player" });

    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    const halter = db.transaction(async (tx) => {
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team.id)).for("update"); // wie mergeTeams: hält das Team
      gesperrt();
      await frei;
      // wie leaveTeam/removeMember: das Team ist gehalten, danach braucht der Vorgang die Nutzerzeile (Benachrichtigung = Fremdschlüssel). Hielte die Löschung die Nutzerzeile und wartete auf das Team, wäre das ein Zyklus (40P01).
      await tx.insert(notifications).values({ userId: mitglied.id, type: "system", title: "Test", body: "Test" } as never);
    });
    await istGesperrt;
    const start = Date.now();
    const lauf = deleteAccount(mitglied.id).then(() => "ok", (e) => e);
    const ergebnis = await Promise.race([lauf, new Promise((res) => setTimeout(() => res("wartet"), 8000))]);
    const dauer = Date.now() - start;
    freigeben();
    await halter;
    await lauf; // der Vorgang läuft nach der Freigabe zu Ende (kein Rest in afterAll/cleanup)
    expect(ergebnis, `die Löschung darf nicht auf die Team-Zeile warten (Dauer ${dauer} ms)`).not.toBe("wartet");
    expect(ergebnis instanceof DomainError, meldung(ergebnis)).toBe(true);
    expect(meldung(ergebnis)).toMatch(/noch einmal/);
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, mitglied.id));
    expect(u.email).not.toMatch(/^geloescht-/); // unverändert
    expect(await db.select().from(teamMembers).where(and(eq(teamMembers.userId, mitglied.id), eq(teamMembers.teamId, team.id)))).toHaveLength(1);
    // danach (Team frei) geht die Löschung
    await deleteAccount(mitglied.id);
    expect((await db.select({ email: users.email }).from(users).where(eq(users.id, mitglied.id)))[0].email).toMatch(/^geloescht-/);
  }, 60_000);
});
