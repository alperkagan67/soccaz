import { afterAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { tournamentPlayers, tournamentTeams } from "@/db/schema-league";
import { createTournament, MIN_PLAYERS_PER_TEAM, registerTeam, setOrganizer } from "@/server/tournaments";
import { hatTeam, requireTeam, requireTeamVollstaendig, teamMitgliederZahl } from "@/server/team-pflicht";
import { cleanup, makeTeam, makeUser, tokenOf } from "./helpers";
import { fuelleTeam, makeVollesTeam } from "./helpers-team";

// Team-Pflicht (Anwaltspaket, Entscheid t2q): Eine NEUE Turnier-Anmeldung braucht ein vollständiges Team (mindestens MIN_PLAYERS_PER_TEAM Mitglieder).
// Bestehende Anmeldungen bleiben unberührt; die Prüfung steht nach allen anderen Prüfungen (deren Meldungen bleiben unverändert).
afterAll(cleanup);

const T0 = Date.now();
const base = { name: "Pflicht-Cup", city: "Essen", startsAt: new Date(T0 + 5 * 86_400_000), registrationDeadline: new Date(T0 + 3 * 86_400_000), maxTeams: 4, durationMin: 120, hourlyCents: 8000, totalCents: 16000, isPrivate: false } as Parameters<typeof createTournament>[1];

async function offenesTurnier() {
  const o = await makeUser("pforg");
  const admin = await makeUser("pfadm", "admin");
  await setOrganizer(admin.id, o.id, true);
  return createTournament(o.id, base);
}

describe("hatTeam / requireTeam", () => {
  it("ohne Team: false und die eine Meldung mit zwei Wegen; mit Team: true", async () => {
    const solo = await makeUser("pfsolo");
    expect(await hatTeam(solo.id)).toBe(false);
    await expect(requireTeam(solo.id)).rejects.toThrow(/brauchst du ein Team.*Gründe eins oder öffne den Einladungslink/);
    const cap = await makeUser("pfcap");
    await makeTeam(cap.id, "Hat");
    expect(await hatTeam(cap.id)).toBe(true);
    await requireTeam(cap.id);
  });
  it("ein archiviertes Team zählt nicht", async () => {
    const cap = await makeUser("pfarch");
    const team = await makeTeam(cap.id, "Archiv");
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, team.id));
    expect(await hatTeam(cap.id)).toBe(false);
  });
});

describe("Turnier-Anmeldung: Mitglieder-Mindestzahl", () => {
  it("Mindestzahl ist MIN_PLAYERS_PER_TEAM (4)", () => {
    expect(MIN_PLAYERS_PER_TEAM).toBe(4);
  });

  for (const mitglieder of [1, 2, 3]) {
    it(`Team mit ${mitglieder} Mitglied(ern): abgelehnt, Meldung mit Ist/Soll und Einladungslink, nichts angelegt`, async () => {
      const t = await offenesTurnier();
      const cap = await makeUser("pfc");
      const { team } = await makeVollesTeam(cap.id, "Klein", mitglieder);
      await expect(registerTeam(cap.id, t.id, team.id, await tokenOf(t.id))).rejects.toThrow(new RegExp(`erst ${mitglieder} von 4 Mitgliedern.*Einladungslink`));
      expect(await db.select().from(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id))).toHaveLength(0);
      expect(await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tournamentId, t.id))).toHaveLength(0);
    });
  }

  for (const mitglieder of [4, 5, 6]) {
    it(`Team mit ${mitglieder} Mitgliedern: Anmeldung geht, der Captain steht im Kader`, async () => {
      const t = await offenesTurnier();
      const cap = await makeUser("pfc");
      const { team } = await makeVollesTeam(cap.id, "Voll", mitglieder);
      await registerTeam(cap.id, t.id, team.id, await tokenOf(t.id));
      expect(await db.select().from(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id))).toHaveLength(1);
      expect((await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tournamentId, t.id))).map((p) => p.userId)).toEqual([cap.id]);
    });
  }

  it("Reihenfolge der Prüfungen: die bisherigen Meldungen (Captain, voll, schon angemeldet, anderes Team) bleiben bei einem kleinen Team unverändert", async () => {
    const t = await offenesTurnier();
    const cap = await makeUser("pfc");
    const klein = await makeTeam(cap.id, "KleinA");
    const fremder = await makeUser("pfx");
    await expect(registerTeam(fremder.id, t.id, klein.id, await tokenOf(t.id))).rejects.toThrow(/Captains/);
    // Captain mit zwei Teams: das erste ist angemeldet (voll), das zweite (klein) meldet die bekannte Meldung, nicht die Mindestzahl
    const { team: voll } = await makeVollesTeam(cap.id, "VollB");
    await registerTeam(cap.id, t.id, voll.id, await tokenOf(t.id));
    await expect(registerTeam(cap.id, t.id, voll.id, await tokenOf(t.id))).rejects.toThrow(/schon angemeldet/);
    await expect(registerTeam(cap.id, t.id, klein.id, await tokenOf(t.id))).rejects.toThrow(/schon in einem anderen Team/);
  });

  it("Bestandsanmeldung bleibt unberührt: ein bereits angemeldetes Team schrumpft unter die Mindestzahl, nichts wird zurückgenommen, die Teamseite und der Kader bleiben", async () => {
    const t = await offenesTurnier();
    const cap = await makeUser("pfc");
    const { team, weitere } = await makeVollesTeam(cap.id, "Schrumpft");
    await registerTeam(cap.id, t.id, team.id, await tokenOf(t.id));
    for (const p of weitere) await db.delete(teamMembers).where(eq(teamMembers.userId, p.id));
    expect(await teamMitgliederZahl(team.id)).toBe(1);
    const anmeldungen = await db.select().from(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id));
    expect(anmeldungen).toHaveLength(1);
    expect(anmeldungen[0].teamId).toBe(team.id);
    // eine NEUE Anmeldung desselben Captains mit demselben Team bleibt "schon angemeldet", nicht "zu klein"
    await expect(registerTeam(cap.id, t.id, team.id, await tokenOf(t.id))).rejects.toThrow(/schon angemeldet/);
  });

  it("requireTeamVollstaendig zählt Mitglieder; fuelleTeam füllt auf und tut bei vollem Team nichts", async () => {
    const cap = await makeUser("pfc");
    const team = await makeTeam(cap.id, "Zahl");
    await expect(requireTeamVollstaendig(team.id, 2)).rejects.toThrow(/erst 1 von 2/);
    expect(await fuelleTeam(team.id, 3)).toHaveLength(2);
    await requireTeamVollstaendig(team.id, 3);
    expect(await fuelleTeam(team.id, 3)).toHaveLength(0);
    expect(await teamMitgliederZahl(team.id)).toBe(3);
  });
});

describe("Wettlauf: Mitglied verlässt das Team während der Anmeldung (Teamzeile FOR SHARE)", () => {
  /** Wartet, bis eine Verbindung auf die des Wettbewerbers wartet (pg_blocking_pids), statt feste Zeiten zu raten. */
  async function wartetAuf(blockerPid: number, timeoutMs = 15_000) {
    const ende = Date.now() + timeoutMs;
    for (;;) {
      const r = await db.execute(sql`select count(*)::int as n from pg_stat_activity where ${blockerPid} = any(pg_blocking_pids(pid))`);
      if ((r.rows[0] as { n: number }).n > 0) return;
      if (Date.now() > ende) throw new Error("Keine Verbindung wartet auf die Sperre (Zeitüberschreitung)");
      await new Promise((res) => setTimeout(res, 25));
    }
  }

  it("ein Mitglied, das gerade entfernt wird (Teamzeile gesperrt, wie removeMember/leaveTeam), lässt die Anmeldung warten; nach der Bestätigung sieht sie 3 von 4", async () => {
    const t = await offenesTurnier();
    const cap = await makeUser("pfr");
    const { team, weitere } = await makeVollesTeam(cap.id, "Wettlauf");
    const token = await tokenOf(t.id);
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    let gesperrt!: (pid: number) => void;
    const sperreBestaetigt = new Promise<number>((r) => (gesperrt = r));
    // Die Entfernung hält die Teamzeile FOR UPDATE (wie lockTeam in team-admin.ts) und löscht das Mitglied, bestätigt aber erst nach dem Tor
    const entfernen = db.transaction(async (tx) => {
      await tx.select().from(teams).where(eq(teams.id, team.id)).for("update");
      await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, weitere[0].id)));
      const pid = ((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid;
      gesperrt(pid); // Signal: Sperre und Löschung stehen, jetzt darf die Anmeldung losgehen
      await tor;
    });
    entfernen.catch(() => undefined); // schlägt der Test vorher fehl, darf keine unbehandelte Ablehnung entstehen
    let anmeldung: Promise<string> | undefined;
    try {
      const pid = await sperreBestaetigt;
      anmeldung = registerTeam(cap.id, t.id, team.id, token).then(() => "angemeldet", (e: Error) => e.message);
      await wartetAuf(pid); // die Anmeldung steht wirklich in der Warteschlange der Teamsperre
    } finally {
      freigeben(); // immer freigeben, sonst hängen Löschung und Anmeldung bei einem Fehlschlag
    }
    await entfernen;
    expect(await anmeldung).toMatch(/erst 3 von 4 Mitgliedern/);
    expect(await db.select().from(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id))).toHaveLength(0);
  });

  it("Verklemmungs-Check (beweist die Sperre nicht, das tut der Test davor): Anmeldung und gleichzeitige Entfernung enden beide, ohne dass eine Verbindung aufgibt", async () => {
    const t = await offenesTurnier();
    const cap = await makeUser("pfr2");
    const { team, weitere } = await makeVollesTeam(cap.id, "Wettlauf2");
    const token = await tokenOf(t.id);
    const [a, b] = await Promise.allSettled([
      registerTeam(cap.id, t.id, team.id, token),
      db.transaction(async (tx) => {
        await tx.select().from(teams).where(eq(teams.id, team.id)).for("update");
        await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, weitere[0].id)));
      }),
    ]);
    expect(b.status).toBe("fulfilled");
    // je nach Reihenfolge angemeldet (Entfernung danach) oder abgelehnt mit 3 von 4 (Entfernung davor)
    if (a.status === "rejected") expect(String((a as PromiseRejectedResult).reason)).toMatch(/erst 3 von 4/);
    else expect(await db.select().from(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id))).toHaveLength(1);
  });
});
