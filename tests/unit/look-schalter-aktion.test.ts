import { beforeEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "@/server/teams";
import { SchonImStandError } from "@/server/look-schalter-fehler";

// Server-Aktion des Look-Schalters: der Wächter (nur Admin 1) läuft auf dem Server VOR jedem Schreiben; wer ihn nicht besteht (Gast, Spieler, Admin 2: requirePermission leitet um und wirft), erreicht den Dienst nie.
const m = vi.hoisted(() => ({ wache: vi.fn(), setzen: vi.fn(), neu: vi.fn(), tag: vi.fn() }));
vi.mock("@/server/session", () => ({ requirePermission: m.wache }));
vi.mock("@/server/look-schalter-admin", () => ({ setLookSchalter: m.setzen }));
vi.mock("next/cache", () => ({ revalidatePath: m.neu, updateTag: m.tag }));

import { setLookSchalterAction } from "@/server/look-schalter-actions";

beforeEach(() => {
  vi.resetAllMocks();
  m.wache.mockResolvedValue({ id: "admin-eins" });
});

describe("setLookSchalterAction", () => {
  it("verlangt die Berechtigung owner und gibt die Kennung des angemeldeten Kontos weiter", async () => {
    expect(await setLookSchalterAction(true)).toEqual({ ok: true });
    expect(m.wache).toHaveBeenCalledWith("owner", "/admin/einstellungen");
    expect(m.setzen).toHaveBeenCalledWith("admin-eins", true);
    expect(m.wache.mock.invocationCallOrder[0]).toBeLessThan(m.setzen.mock.invocationCallOrder[0]);
    expect(m.neu).toHaveBeenCalledWith("/", "layout");
  });

  it("scheitert der Wächter (Umleitung), wird nichts geschrieben", async () => {
    m.wache.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(setLookSchalterAction(true)).rejects.toThrow("NEXT_REDIRECT");
    expect(m.setzen).not.toHaveBeenCalled();
    expect(m.neu).not.toHaveBeenCalled();
  });

  it("Cache-Tag und Seiten werden nach Erfolg UND auf dem Pfad 'schon im Zustand' erneuert, bei echtem Fehler nicht (Betrieb: ein Klick auf den aktuellen Zustand holt den Wert nach)", async () => {
    expect(await setLookSchalterAction(true)).toEqual({ ok: true });
    expect(m.tag).toHaveBeenCalledWith("look-schalter");
    expect(m.neu).toHaveBeenCalledWith("/", "layout");
    m.tag.mockClear();
    m.neu.mockClear();
    m.setzen.mockRejectedValueOnce(new SchonImStandError("Das neue Aussehen ist schon eingeschaltet."));
    expect(await setLookSchalterAction(true)).toEqual({ error: "Das neue Aussehen ist schon eingeschaltet." });
    expect(m.tag).toHaveBeenCalledWith("look-schalter");
    expect(m.neu).toHaveBeenCalledWith("/", "layout");
    m.tag.mockClear();
    m.neu.mockClear();
    m.setzen.mockRejectedValueOnce(new DomainError("Das darf nur Admin 1."));
    expect(await setLookSchalterAction(true)).toEqual({ error: "Das darf nur Admin 1." });
    m.setzen.mockRejectedValueOnce(new Error("Datenbank weg"));
    await expect(setLookSchalterAction(true)).rejects.toThrow("Datenbank weg");
    expect(m.tag).not.toHaveBeenCalled();
    expect(m.neu).not.toHaveBeenCalled();
  });

  it("ein anderer Wert als Ja/Nein wird abgewiesen", async () => {
    expect(await setLookSchalterAction("true" as unknown as boolean)).toEqual({ error: "Ungültige Eingabe." });
    expect(m.setzen).not.toHaveBeenCalled();
  });

  it("fachliche Fehler kommen als Meldung zurück, andere werden nicht verschluckt", async () => {
    m.setzen.mockRejectedValueOnce(new DomainError("Das darf nur Admin 1."));
    expect(await setLookSchalterAction(false)).toEqual({ error: "Das darf nur Admin 1." });
    m.setzen.mockRejectedValueOnce(new Error("Datenbank weg"));
    await expect(setLookSchalterAction(false)).rejects.toThrow("Datenbank weg");
  });
});
