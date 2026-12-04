import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MatchPhotos } from "@/app/spiele/[id]/MatchPhotos";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: () => null }));

// „Foto löschen“: eigene Zeile unter dem Bild (verdeckt nichts), Höhe 44 px aus .btn, volle Kachelbreite.
describe("Foto löschen", () => {
  const html = renderToStaticMarkup(createElement(MatchPhotos, { matchId: "m", photos: [{ id: "p1", mine: true }], canModerate: false, canUpload: false } as never));
  it("Knopf steht nach dem Bild, nicht darüber, ohne verkleinernde Klassen", () => {
    const knopf = /<button[^>]*aria-label="Foto löschen"[^>]*>/.exec(html)?.[0] ?? "";
    expect(knopf).toContain('class="btn btn-ghost mt-1 w-full text-sm"');
    expect(knopf).not.toMatch(/absolute|min-h-|py-0/);
    expect(html.indexOf(knopf)).toBeGreaterThan(html.indexOf("</a>"));
  });
});
