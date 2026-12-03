import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Sprachumschalter nur auf /hilfe (Entscheid t2q 2026-12-03, gegen Mischsprache): Die Hilfe ist die einzige Seite, die in beiden Sprachen vollständig ist.
// Der Sprach-Cookie (socaz_locale) und die Übersetzungen bleiben überall wirksam; bestehende englische Nutzer behalten ihre Sprache.
const lies = (p: string) => readFileSync(p, "utf8");

describe("Sprachumschalter nur auf /hilfe", () => {
  it("Fußzeile ohne Umschalter: weder Footer noch LookFuss kennen LanguageSwitch", () => {
    for (const f of ["src/components/Footer.tsx", "src/components/look/LookFuss.tsx"]) expect(lies(f), f).not.toContain("LanguageSwitch");
  });
  it("die Hilfe zeigt den Umschalter im Seitenkopf, mit der Sprache aus dem Cookie", () => {
    const h = lies("src/app/hilfe/page.tsx");
    expect(h).toContain('import { LanguageSwitch } from "@/components/LanguageSwitch";');
    expect(h).toContain('<LanguageSwitch current={locale} label={t("footer.language")} />');
  });
  it("kein anderer Ort in src benutzt den Umschalter (nur /hilfe)", () => {
    const stellen = ["src/app", "src/components"].flatMap((d) => treffer(d));
    expect(stellen.sort()).toEqual(["src/app/hilfe/page.tsx"]);
  });
  it("der Umschalter selbst (Tippfläche, ein Formular je Sprache) und der Schlüssel footer.language bleiben", () => {
    expect(lies("src/components/LanguageSwitch.tsx")).toContain("setLocaleAction");
    expect(lies("src/lib/i18n.ts")).toContain('"footer.language"');
  });
});

import { readdirSync, statSync } from "node:fs";
function treffer(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = `${dir}/${n}`;
    if (statSync(p).isDirectory()) return treffer(p);
    return /\.tsx?$/.test(n) && n !== "LanguageSwitch.tsx" && lies(p).includes("<LanguageSwitch") ? [p] : [];
  });
}
