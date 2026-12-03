import { beforeEach, describe, expect, it, vi } from "vitest";
import { inhaltBegrenzt, vonEigenerSeite } from "@/server/anfrage-schutz";

// Bild-Routen: nur Anfragen von der eigenen Seite; die Größe zählt am gelesenen Inhalt, nicht an der Angabe im Kopf.
const m = vi.hoisted(() => ({ user: { id: "u1", role: "player" } as { id: string; role: string } | null, store: vi.fn(async () => "/api/media/x"), remove: vi.fn(async () => undefined) }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => m.user }));
vi.mock("@/server/turnier-only", () => ({ spielGesperrt: async () => false, gesperrteAntwort: () => new Response(null, { status: 404 }) }));
vi.mock("@/server/media", () => ({ MAX_UPLOAD_BYTES: 1000, storeImage: m.store, removeMedia: m.remove, getMedia: async () => null, getMediaFuerGast: async () => null }));

const kopf = (h: Record<string, string>) => new Request("http://socaz.test/api/media", { method: "POST", headers: { host: "socaz.test", ...h } });
const strom = (bytes: number) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes; i += 100) c.enqueue(new Uint8Array(Math.min(100, bytes - i)));
      c.close();
    },
  });

describe("vonEigenerSeite", () => {
  it("gleiche Herkunft ja; fremde, unlesbare oder fehlende Angabe nein", () => {
    expect(vonEigenerSeite(kopf({ origin: "http://socaz.test" }))).toBe(true);
    expect(vonEigenerSeite(kopf({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(vonEigenerSeite(kopf({ origin: "https://andere.test" }))).toBe(false);
    expect(vonEigenerSeite(kopf({ origin: "null" }))).toBe(false);
    expect(vonEigenerSeite(kopf({}))).toBe(false);
    expect(vonEigenerSeite(kopf({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(vonEigenerSeite(kopf({ origin: "https://andere.test", "sec-fetch-site": "same-origin" }))).toBe(false);
  });
});

describe("inhaltBegrenzt", () => {
  it("bricht über der Grenze ab, auch ohne Content-Length und bei zu kleiner Angabe", async () => {
    const ohne = new Request("http://x/", { method: "POST", body: strom(1500), duplex: "half" } as RequestInit);
    expect(await inhaltBegrenzt(ohne, 1000)).toBeNull();
    const gelogen = new Request("http://x/", { method: "POST", body: strom(1500), headers: { "content-length": "10" }, duplex: "half" } as RequestInit);
    expect(await inhaltBegrenzt(gelogen, 1000)).toBeNull();
    const klein = new Request("http://x/", { method: "POST", body: strom(500), duplex: "half" } as RequestInit);
    expect((await inhaltBegrenzt(klein, 1000))?.length).toBe(500);
  });
});

describe("POST /api/media und DELETE /api/media/[id]", () => {
  beforeEach(() => {
    m.store.mockClear();
    m.remove.mockClear();
    m.user = { id: "u1", role: "player" };
  });
  const formular = (groesse: number) => {
    const f = new FormData();
    f.set("kind", "avatar");
    f.set("refId", "3f2a7c1e-0000-4000-8000-000000000001");
    f.set("file", new File([new Uint8Array(groesse)], "a.png", { type: "image/png" }));
    return f;
  };
  it("ohne Herkunftsangabe: 403, nichts gespeichert oder gelöscht", async () => {
    const { POST } = await import("@/app/api/media/route");
    const { DELETE } = await import("@/app/api/media/[id]/route");
    expect((await POST(new Request("http://socaz.test/api/media", { method: "POST", headers: { host: "socaz.test" }, body: formular(10) }))).status).toBe(403);
    expect((await DELETE(new Request("http://socaz.test/api/media/x", { method: "DELETE", headers: { host: "socaz.test" } }), { params: Promise.resolve({ id: "x" }) } as never)).status).toBe(403);
    expect(m.store).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
  });
  it("zu großer Inhalt ohne Content-Length: 413; kleines Bild von der eigenen Seite: gespeichert", async () => {
    const { POST } = await import("@/app/api/media/route");
    const roh = await new Response(formular(200_000)).arrayBuffer();
    const typ = new Response(formular(1)).headers.get("content-type")!;
    const gross = new Request("http://socaz.test/api/media", { method: "POST", headers: { host: "socaz.test", origin: "http://socaz.test", "content-type": typ }, body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(roh)); c.close(); } }), duplex: "half" } as RequestInit);
    expect((await POST(gross)).status).toBe(413);
    expect(m.store).not.toHaveBeenCalled();
    const ok = await POST(new Request("http://socaz.test/api/media", { method: "POST", headers: { host: "socaz.test", origin: "http://socaz.test" }, body: formular(10) }));
    expect(ok.status).toBe(200);
    expect(m.store).toHaveBeenCalledTimes(1);
  });
});
