import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_UPLOAD_BYTES, storeImage } from "@/server/media";
import { getCurrentUser } from "@/server/session";
import { DomainError } from "@/server/teams";
import { gesperrteAntwort, spielGesperrt } from "@/server/turnier-only";
import { inhaltBegrenzt, vonEigenerSeite } from "@/server/anfrage-schutz";

const fields = z.object({ kind: z.enum(["avatar", "team_logo", "match_photo"]), refId: z.string().uuid() });

/** Bild hochladen (multipart). Nur von der eigenen Seite aus, mit Anmeldung. */
export async function POST(request: Request) {
  if (!vonEigenerSeite(request)) return NextResponse.json({ error: "Nicht erlaubt." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });
  // Größe am tatsächlich gelesenen Inhalt, nicht nur an der Angabe im Kopf
  const inhalt = await inhaltBegrenzt(request, MAX_UPLOAD_BYTES + 100_000);
  if (inhalt === null) return NextResponse.json({ error: "Das Bild ist größer als 5 MB." }, { status: 413 });

  const form = await new Response(new Uint8Array(inhalt), { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData().catch(() => null);
  const parsed = fields.safeParse({ kind: form?.get("kind"), refId: form?.get("refId") });
  const file = form?.get("file");
  if (!parsed.success || !(file instanceof File)) return NextResponse.json({ error: "Unvollständige Anfrage." }, { status: 400 });

  try {
    if (parsed.data.kind === "match_photo" && (await spielGesperrt(parsed.data.refId))) return gesperrteAntwort(); // TURNIER_ONLY: Spielfotos nur zu Turnier-Spielen
    const url = await storeImage({ id: user.id, role: user.role }, parsed.data.kind, parsed.data.refId, Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ url });
  } catch (error) {
    if (error instanceof DomainError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
