import { afterEach, describe, expect, it, vi } from "vitest";

// Rechte-Inventur R6: Das feste Entwicklungs-Geheimnis gilt NUR außerhalb von production; in Produktion ohne JOB_SECRET ist die Route zu.
const m = vi.hoisted(() => ({ run: vi.fn(async () => 0) }));
vi.mock("@/server/jobs", () => ({ JOBS: { probe: true }, runJob: m.run }));

const rufe = async (geheimnis: string | null) => {
  const { POST } = await import("@/app/api/jobs/[name]/route");
  const headers: Record<string, string> = geheimnis === null ? {} : { "x-job-secret": geheimnis };
  return (await POST(new Request("http://x/api/jobs/probe", { method: "POST", headers }), { params: Promise.resolve({ name: "probe" }) } as never)).status;
};
const ohneGeheimnis = () => {
  vi.stubEnv("JOB_SECRET", "x");
  delete process.env.JOB_SECRET;
};
afterEach(() => {
  vi.unstubAllEnvs();
  m.run.mockClear();
});

describe("/api/jobs/[name]", () => {
  it("Produktion ohne JOB_SECRET: immer 403, auch mit dem Entwicklungs-Geheimnis", async () => {
    ohneGeheimnis();
    vi.stubEnv("NODE_ENV", "production");
    for (const g of [null, "", "dev-job-secret", "x"]) expect(await rufe(g), String(g)).toBe(403);
    expect(m.run).not.toHaveBeenCalled();
  });
  it("mit JOB_SECRET gilt nur dieses", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JOB_SECRET", "geheim-1234");
    expect(await rufe("dev-job-secret")).toBe(403);
    expect(await rufe("geheim-1234")).toBe(200);
  });
  it("Entwicklung ohne JOB_SECRET: das feste Geheimnis gilt (darum jede erreichbare Instanz als production betreiben)", async () => {
    ohneGeheimnis();
    vi.stubEnv("NODE_ENV", "development");
    expect(await rufe("dev-job-secret")).toBe(200);
  });
});
