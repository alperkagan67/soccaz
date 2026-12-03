// Schalter-Flip (t2q, Plan docs/loop plan-schalter-flip): Dev-Seeds schalten Zahlungen UND Kartenmodell EIN, damit Entwickler das Kartenmodell nutzen. Produktion bleibt AUS/AUS
// (Standardwerte, keine Migration): die Seeds laufen nur hinter assertSeedAllowed (scripts/lib/seed-guard.ts: localhost:5433, soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production).
// Automatisierte Tests starten trotzdem immer AUS/AUS (tests/integration/setup.ts, tests/e2e/global-setup.ts, tests/cleanup.ts); Entwickler setzen die Schalter nach einem Testlauf
// mit `node --env-file=.env.local scripts/seed-demo.mjs` (idempotent) oder auf der Admin-Seite wieder.
type Q = { query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };

export const DEV_SWITCHES = ["payments_enabled", "card_payments_enabled"] as const;

/** Setzt beide Schalter auf true (Upsert). Idempotent: schon gesetzte Werte werden nicht erneut geschrieben, eine Audit-Zeile (Akteur null) nur bei einer Aenderung. Gibt die geaenderten Schluessel zurueck. */
export async function enableCardModel(q: Q): Promise<string[]> {
  const changed: string[] = [];
  for (const key of DEV_SWITCHES) {
    const before = (await q.query("select value from settings where key = $1", [key])).rows[0]?.value ?? null;
    if (before === true) continue;
    await q.query("insert into settings (key, value) values ($1, 'true'::jsonb) on conflict (key) do update set value = 'true'::jsonb, updated_at = now()", [key]);
    await q.query("insert into audit_log (actor_id, action, entity, entity_id, before, after) values (null, 'setting.change', 'setting', $1, $2::jsonb, $3::jsonb)", [key, JSON.stringify({ value: before }), JSON.stringify({ value: true })]);
    changed.push(key);
  }
  return changed;
}

/** Merker (Backlog 433): welche Schalter dieser Seed selbst von AUS auf EIN gestellt hat; nur sie nimmt --clean zurueck. */
export const DEV_SWITCHES_MERKER = "dev_seed_schalter";
const gemerkt = async (q: Q): Promise<string[]> => {
  const v = (await q.query("select value from settings where key = $1", [DEV_SWITCHES_MERKER])).rows[0]?.value;
  return Array.isArray(v) ? DEV_SWITCHES.filter((k) => v.includes(k)) : [];
};

/** Wie enableCardModel, merkt sich aber die dabei geaenderten Schalter (zusammen mit schon gemerkten). */
export async function enableCardModelMerken(q: Q): Promise<string[]> {
  const changed = await enableCardModel(q);
  if (changed.length) {
    const alle = [...new Set([...(await gemerkt(q)), ...changed])];
    await q.query("insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = $2::jsonb, updated_at = now()", [DEV_SWITCHES_MERKER, JSON.stringify(alle)]);
  }
  return changed;
}

/** Stellt die gemerkten Schalter wieder auf AUS (Audit-Zeile je Aenderung) und loescht den Merker. Von Hand oder anders Eingeschaltetes bleibt. null = nichts gemerkt. */
export async function restoreCardModel(q: Q): Promise<string[] | null> {
  const keys = await gemerkt(q);
  if (!keys.length) return null;
  const changed: string[] = [];
  for (const key of keys) {
    const r = await q.query("update settings set value = 'false'::jsonb, updated_at = now() where key = $1 and value = 'true'::jsonb returning key", [key]);
    if (!r.rows.length) continue;
    await q.query("insert into audit_log (actor_id, action, entity, entity_id, before, after) values (null, 'setting.change', 'setting', $1, $2::jsonb, $3::jsonb)", [key, JSON.stringify({ value: true }), JSON.stringify({ value: false })]);
    changed.push(key);
  }
  await q.query("delete from settings where key = $1", [DEV_SWITCHES_MERKER]);
  return changed;
}
