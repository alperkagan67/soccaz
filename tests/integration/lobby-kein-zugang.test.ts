import { afterAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { cleanup, makeMatch, makeUser } from "./helpers";

// Backlog 524: Fremde sehen bei einem privaten Spiel eine Erklärung ohne Spieldaten; Mitglieder die Lobby; Gäste gehen zur Anmeldung.
let currentUserId = "";
vi.mock("@/auth", () => ({ auth: async () => (currentUserId ? { user: { id: currentUserId } } : null), signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); }, notFound: () => { throw new Error("NOTFOUND"); }, useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/lobby", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const { default: Lobby } = await import("@/app/lobby/[id]/page");

afterAll(async () => {
  await cleanup();
});

async function seite(id: string) {
  const el = await Lobby({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as Parameters<typeof Lobby>[0]);
  const strom = await renderToReadableStream(el as ReactElement);
  await strom.allReady;
  return (await new Response(strom).text()).replace(/<!-- -->/g, "");
}

describe("privates Spiel: Zugang zur Lobby", () => {
  it("Fremde: Erklärung ohne Spieldaten; Mitglied: Lobby; Gast: Anmeldung; unbekannte Kennung bleibt 404", async () => {
    const m = await makeMatch();
    await db.update(matches).set({ visibility: "private" }).where(eq(matches.id, m.match.id));

    currentUserId = (await makeUser("kzfremd")).id;
    const fremd = await seite(m.match.id);
    expect(fremd).toContain("Diese Lobby ist nicht für dich freigegeben");
    expect(fremd).toContain('href="/app"');
    for (const wert of [m.home.name, m.away.name, m.match.id, m.home.id, m.adminA.id]) expect(fremd, String(wert)).not.toContain(String(wert));

    currentUserId = m.adminA.id;
    const mitglied = await seite(m.match.id);
    expect(mitglied).not.toContain("nicht für dich freigegeben");
    expect(mitglied).toContain(m.home.name);

    currentUserId = "";
    await expect(seite(m.match.id)).rejects.toThrow(/REDIRECT:\/anmelden\?next=/);

    currentUserId = m.adminA.id;
    await expect(seite("00000000-0000-4000-8000-000000000000")).rejects.toThrow("NOTFOUND");
  });

  it("Turnierspiel, Fremder: Umleitung auf die Spielseite statt der Erklärung mit Einladungshinweis (auch als Gast)", async () => {
    const m = await makeMatch();
    await db.update(matches).set({ kind: "tournament", visibility: "private" }).where(eq(matches.id, m.match.id));
    const ziel = `REDIRECT:/spiele/${m.match.id}`;
    currentUserId = (await makeUser("kzturnier")).id;
    await expect(seite(m.match.id)).rejects.toThrow(ziel);
    currentUserId = "";
    await expect(seite(m.match.id)).rejects.toThrow(ziel);
  });
});
