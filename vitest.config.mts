import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Werkzeug-Tests, die ERST NACH allen anderen und einzeln laufen (Backlog 721): ihr Kaltstart liest sehr viele Dateien und verhungert unter der Last der parallelen Läufe.
 * ops-pool: ESLint mit der Next-Konfiguration braucht allein etwa 3 s, im vollen Lauf über 60 s. Nur eintragen, was diese Ursache messbar zeigt.
 */
export const NACHEINANDER = ["tests/unit/ops-pool.test.ts"];

export default defineConfig({
  test: {
    testTimeout: 15_000, // 5 s (Standard) waren unter Last zu knapp (Kaltimporte, Skriptstarts); echte Hänger zeigt das Limit weiter
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], exclude: [...configDefaults.exclude, ...NACHEINANDER], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "unit-nacheinander", include: NACHEINANDER, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
});
