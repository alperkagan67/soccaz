import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";

// Barrierefreiheit im MELDEMODUS: meldet Verstöße in die Ausgabe und als Anhang, lässt NIE einen Test fehlschlagen.
// Erst wenn die Funde bekannt und abgebaut sind, kann daraus eine Prüfung werden (eigener Entscheid).
const REGELN = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function axeMelden(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  try {
    const { violations } = await new AxeBuilder({ page }).withTags(REGELN).analyze();
    console.log(`[axe] ${name}: ${violations.length === 0 ? "keine Verstöße" : `${violations.length} Verstöße`}`);
    if (violations.length === 0) return;
    const kurz = violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, stellen: v.nodes.length, ziele: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) }));
    for (const v of kurz) console.log(`[axe] ${name}: ${v.id} (${v.impact ?? "ohne Stufe"}), ${v.stellen} Stelle(n), z. B. ${v.ziele[0]}: ${v.help}`);
    await testInfo.attach(`axe ${name}`, { body: JSON.stringify(kurz, null, 2), contentType: "application/json" });
  } catch (fehler) {
    // auch eine nicht gelaufene Prüfung darf den Test nicht rot machen, sie muss aber sichtbar sein
    console.log(`[axe] ${name}: Prüfung nicht gelaufen: ${fehler instanceof Error ? fehler.message.split("\n")[0] : String(fehler)}`);
  }
}
