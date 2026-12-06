// Adresse der App für Playwright. Es gibt bewusst KEINEN Standardwert: Ein Lauf ohne gesetzte E2E_BASE_URL traf sonst still den Haupt-Port 3100
// (den Entwicklungsserver des Nutzers, mit dessen Datenbank) und legte dort Testkonten an. Die CI setzt E2E_BASE_URL im Job (.github/workflows/ci.yml).
export function e2eBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const wert = env.E2E_BASE_URL?.trim();
  if (!wert) {
    throw new Error(
      "E2E_BASE_URL ist nicht gesetzt. Lokale Playwright-Läufe brauchen die Adresse des eigenen Servers, zum Beispiel E2E_BASE_URL=http://127.0.0.1:3102 (Worker-Port, nie 3100). Es gibt keinen Standardwert.",
    );
  }
  return wert;
}
