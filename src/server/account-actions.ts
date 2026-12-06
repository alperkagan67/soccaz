"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signOut } from "@/auth";
import type { ActionState } from "@/lib/validation";
import { deleteAccount, gibProfilFuerMitgliederFrei, setzeGastProfil, updateProfile } from "./account";
import { requireUser } from "./session";
import { DomainError } from "./teams";

const profileSchema = z.object({
  name: z.string(),
  city: z.string(),
  position: z.string(),
  profilePublic: z.string().optional(),
  gastProfil: z.string().max(10).optional(),
  rankingsFeld: z.string().max(2).optional(), // "1": das Feld "In Ranglisten anzeigen" wurde mitgesendet (ein abgewähltes Kästchen fehlt sonst in den Formulardaten)
  inRanglisten: z.string().optional(),
  ueber18: z.string().optional(),
  bio: z.string().max(2000).optional(),
  nickname: z.string().max(200).optional(),
  accentColor: z.string().max(20).optional(),
  shirtNumber: z.string().max(5).optional(),
  favoriteClub: z.string().max(200).optional(),
  strongFoot: z.string().max(20).optional(),
});

/** Nur die Wahl "Profil für Gäste sichtbar" (Hinweis auf dem eigenen Profil). Die Nutzer-ID kommt aus der Sitzung; die Regeln prüft setzeGastProfil. */
export async function gastProfilWahlAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/app/einstellungen");
  try {
    await setzeGastProfil(user.id, String(formData.get("gastProfil") ?? ""), formData.get("ueber18") === "on");
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spieler/${user.id}`);
  revalidatePath("/app/einstellungen", "layout");
  return { ok: true };
}

/** Nur "für angemeldete Mitglieder sichtbar" (Angebot auf "Mitspieler gesucht"); die Nutzer-ID kommt aus der Sitzung. */
export async function profilFuerMitgliederFreigebenAction(): Promise<ActionState> {
  const user = await requireUser("/mitspieler");
  await gibProfilFuerMitgliederFrei(user.id);
  revalidatePath("/mitspieler");
  revalidatePath(`/spieler/${user.id}`);
  revalidatePath("/app/einstellungen", "layout");
  return { ok: true };
}

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/app/einstellungen");
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Bitte prüfe deine Eingabe." };
  try {
    await updateProfile(user.id, { ...parsed.data, profilePublic: parsed.data.profilePublic === "on", rankingsVisible: parsed.data.rankingsFeld === "1" ? parsed.data.inRanglisten === "on" : undefined, gastProfil: parsed.data.gastProfil, ueber18: parsed.data.ueber18 === "on" });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath("/app/einstellungen", "layout");
  revalidatePath(`/spieler/${user.id}`);
  return { ok: true };
}

export async function deleteAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/app/einstellungen");
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "LÖSCHEN") return { error: "Bitte tippe LÖSCHEN zur Bestätigung." };
  try {
    await deleteAccount(user.id);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  await signOut({ redirectTo: "/?konto=geloescht" });
  redirect("/");
}
