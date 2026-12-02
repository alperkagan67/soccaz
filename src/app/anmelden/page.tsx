import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { KontoHinweis } from "@/components/KontoHinweis";
import { LookSeite } from "@/components/look/LookSeite";
import { appleLoginEnabled } from "@/lib/apple-login";
import { safeInternalPath } from "@/lib/safe-path";
import { einladungKontext } from "@/server/einladung-kontext";
import { getT } from "@/server/locale";
import { lookAn } from "@/server/look-schalter";
import { getCurrentUser, isCurrentSessionBanned } from "@/server/session";
import { AnmeldenLook } from "./AnmeldenLook";

export const metadata: Metadata = { title: "Anmelden" };

export default async function SignInPage({ searchParams }: PageProps<"/anmelden">) {
  const params = await searchParams;
  const next = safeInternalPath(params.next);
  if (await getCurrentUser()) redirect(next);
  const banned = await isCurrentSessionBanned();
  const { t } = await getT();

  const hasGoogle = Boolean(process.env.AUTH_GOOGLE_ID);
  const hasApple = appleLoginEnabled(process.env);
  const fehler = typeof params.fehler === "string" ? params.fehler : "";
  const isDev = process.env.NODE_ENV !== "production";

  // Neuer Look (Schalter look_start_enabled, Standard AUS): die Anmelde-Aktionen bleiben HIER, die Oberfläche steht in AnmeldenLook.
  // ACHTUNG: Die Aktionen stehen unten im bisherigen Zweig noch einmal; beide Zweige gleich halten (tests/unit/look-neuling.test.ts prüft das).
  if (await lookAn()) {
    const anmelden = async (anbieter: "google" | "apple") => {
      "use server";
      await signIn(anbieter, { redirectTo: next });
    };
    const devAnmelden = async (formData: FormData) => {
      "use server";
      await signIn("dev", { email: String(formData.get("email") ?? ""), name: String(formData.get("name") ?? ""), redirectTo: next });
    };
    const einladung = await einladungKontext(next); // nur bei ?next=/einladung/<Token>: Teamname und Stadt eines gültigen Links
    return (
      <LookSeite>
        <AnmeldenLook einladung={einladung} gesperrt={banned} fehler={fehler} hatGoogle={hasGoogle} hatApple={hasApple} istDev={isDev} googleAktion={anmelden.bind(null, "google")} appleAktion={anmelden.bind(null, "apple")} devAktion={devAnmelden} />
      </LookSeite>
    );
  }

  return (
    <section className="mx-auto mt-8 max-w-sm space-y-4">
      <h1 className="text-2xl font-bold">{t("signin.title")}</h1>
      {banned && (
        <p className="card border-ink text-sm text-ink" role="alert">
          {t("signin.banned")}
        </p>
      )}
      {fehler === "apple_email" && (
        <p className="card border-ink text-sm text-ink" role="alert">
          {t("signin.appleEmail")}
        </p>
      )}
      {fehler === "apple_keine_email" && (
        <p className="card border-ink text-sm text-ink" role="alert">
          {t("signin.appleKeineEmail")}
        </p>
      )}
      <p className="text-muted">{t(hasApple ? "signin.leadApple" : "signin.lead")}</p>

      {hasGoogle ? (
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: next });
          }}
        >
          <button className="btn btn-primary w-full">{t("signin.google")}</button>
        </form>
      ) : (
        <p className="card text-sm text-muted">
          {isDev
            ? "Google-Login ist hier nicht eingerichtet. Zum Ausprobieren melde dich unten mit dem Dev-Login an."
            : t("signin.unavailable")}
        </p>
      )}

      {hasApple && (
        <form
          action={async () => {
            "use server";
            await signIn("apple", { redirectTo: next });
          }}
        >
          <button className="btn btn-ghost w-full">{t("signin.apple")}</button>
        </form>
      )}

      <KontoHinweis />

      {isDev && (
        <form
          className="card space-y-3"
          action={async (formData: FormData) => {
            "use server";
            await signIn("dev", {
              email: String(formData.get("email") ?? ""),
              name: String(formData.get("name") ?? ""),
              redirectTo: next,
            });
          }}
        >
          <p className="text-sm font-semibold text-ink">Dev-Login (nur lokal)</p>
          <div>
            <label className="label" htmlFor="email">E-Mail</label>
            <input id="email" name="email" type="email" required defaultValue="dev@soccav2.local" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="name">Name</label>
            <input id="name" name="name" defaultValue="Dev User" className="field" />
          </div>
          <button className="btn btn-ghost w-full">Als Dev-Nutzer anmelden</button>
        </form>
      )}
    </section>
  );
}
