// Adresse der App für Playwright. Es gibt bewusst KEINEN Standardwert: Ein Lauf ohne gesetzte E2E_BASE_URL traf sonst still den Haupt-Port 3100
// (den Entwicklungsserver des Nutzers, mit dessen Datenbank) und legte dort Testkonten an. Auch eine ausdrücklich gesetzte Adresse mit Port 3100 gilt nur
// in der CI (Umgebungsvariable CI gesetzt; die CI startet ihren eigenen Server auf 3100, .github/workflows/ci.yml); lokal wird sie abgewiesen.
export function e2eBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const wert = env.E2E_BASE_URL?.trim();
  if (!wert) {
    throw new Error(
      "E2E_BASE_URL ist nicht gesetzt. Lokale Playwright-Läufe brauchen die Adresse des eigenen Servers, zum Beispiel E2E_BASE_URL=http://127.0.0.1:3102 (Worker-Port, nie 3100). Es gibt keinen Standardwert.",
    );
  }
  let url: URL;
  try {
    url = new URL(wert);
  } catch {
    throw new Error(`E2E_BASE_URL ist keine gültige Adresse: ${wert}`);
  }
  // Nur http: oder https:. Ohne Schema ("localhost:3100") liest URL "localhost:" als Schema und verlöre den Port; solche Eingaben werden abgewiesen.
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`E2E_BASE_URL braucht http:// oder https:// am Anfang: ${wert}`);
  const port = url.port;
  if (port === "3100" && !env.CI) {
    throw new Error("E2E_BASE_URL zeigt auf Port 3100 (Haupt-Server des Nutzers). Lokal nur den eigenen Worker-Port nutzen, zum Beispiel http://127.0.0.1:3102. Port 3100 ist nur in der CI erlaubt.");
  }
  return wert;
}
