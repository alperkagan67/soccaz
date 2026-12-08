import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Server-Protokolle ohne Parameterwerte und Token: Postgres (Compose-Dienst db) und Caddy (Produktion und Staging).
const root = join(__dirname, "..", "..");
const src = (f: string) => readFileSync(join(root, f), "utf8").replace(/\r\n/g, "\n");
const ohneKommentare = (s: string) => s.replace(/^\s*#.*$/gm, "");

describe("Postgres-Protokoll", () => {
  const compose = ohneKommentare(src("docker-compose.yml"));
  const db = compose.slice(compose.indexOf("\n  db:"), compose.indexOf("\n  migrate:"));
  it.each([
    "log_error_verbosity=terse", // kein DETAIL, HINT, QUERY, CONTEXT
    "log_min_error_statement=panic", // die fehlerhafte Anweisung (mit Werten) wird nicht mitgeschrieben
    "log_parameter_max_length=0",
    "log_parameter_max_length_on_error=0",
    "log_statement=none",
    "log_min_duration_statement=-1",
    "log_line_prefix=%m [%p] %e ", // Fehlerkennung (SQLSTATE) je Zeile: Fehlersuche ohne Details
  ])("Dienst db startet mit -c %s", (einstellung) => {
    expect(db).toContain(`"-c", "${einstellung}"`);
  });
  it("als Startbefehl des Servers; das Staging-Override ändert daran nichts", () => {
    expect(db).toMatch(/command: \["postgres", "-c"/);
    expect(src("docker-compose.staging.yml")).not.toMatch(/\n {2}db:/);
  });
});

describe.each(["Caddyfile", "Caddyfile.staging"])("%s", (datei) => {
  const c = ohneKommentare(src(datei));
  const global = c.slice(0, c.indexOf("{$SITE_ADDRESS::80}"));
  it("Fehlerprotokoll (Standard-Logger) ohne Adresse, Anfrage-Köpfe (Referer) und Antwort-Köpfe (Location)", () => {
    expect(global.trim().startsWith("{")).toBe(true);
    expect(global).toMatch(/log default \{\s*format filter \{\s*wrap json\s*fields \{/);
    for (const feld of ["request>uri delete", "request>headers delete", "resp_headers delete"]) expect(global).toContain(feld);
  });
  it("Fehlerprotokoll ohne Adresse des Absenders: remote_ip, remote_port, client_ip werden gelöscht, nicht nur gekürzt (Projektregel: keine IP-Speicherung)", () => {
    for (const feld of ["request>remote_ip delete", "request>remote_port delete", "request>client_ip delete"]) expect(global).toContain(feld);
    // Gegenprobe: jedes dieser Felder steht NUR mit delete im Filter (kein ip_mask, keine andere Behandlung)
    for (const feld of ["remote_ip", "remote_port", "client_ip"]) expect([...global.matchAll(new RegExp(`request>${feld}\\s+(\\S+)`, "g"))].map((m) => m[1])).toEqual(["delete"]);
    expect(global).not.toContain("ip_mask");
  });
  it("kein Zugriffsprotokoll (im Seitenblock keine log-Anweisung) und keine Zugangsdaten im Protokoll", () => {
    expect(c.slice(global.length)).not.toMatch(/^\s*(log|log_append)\b/m);
    expect(c).not.toContain("log_credentials");
    expect(c).not.toMatch(/^\s*debug\b/m);
  });
});

describe("Protokoll-Begrenzung (Docker)", () => {
  const compose = ohneKommentare(src("docker-compose.yml"));
  const dienste = compose.slice(compose.indexOf("\nservices:\n"), compose.indexOf("\nvolumes:\n"));
  const namen = [...dienste.matchAll(/^ {2}([a-z][a-z0-9_-]*):$/gm)].map((m) => m[1]);
  it("höchstens 3 Dateien zu 10 MB je Dienst", () => {
    expect(compose).toMatch(/x-protokoll: &protokoll\s+driver: json-file\s+options:\s+max-size: "10m"\s+max-file: "3"/);
  });
  it("jeder Dienst nutzt die Begrenzung (auch ein neu dazukommender); das Staging-Override ändert sie nicht", () => {
    expect(namen).toEqual(["db", "migrate", "app", "caddy", "backup", "uptime"]);
    expect(dienste.match(/^ {4}logging: \*protokoll$/gm)).toHaveLength(namen.length);
    expect(src("docker-compose.staging.yml")).not.toContain("logging");
  });
});

describe("Ausrollen", () => {
  it("Update-Anleitung und beide Caddyfiles nennen das Neu-Erstellen von Caddy (sonst bleibt der Filter bei laufenden Stacks aus)", () => {
    const betrieb = src("docs/BETRIEB.md");
    const update = betrieb.slice(betrieb.indexOf("## Update"), betrieb.indexOf("## Sicherung und Wiederherstellung"));
    expect(update).toMatch(/docker compose up -d --build\ndocker compose up -d --force-recreate caddy\n/);
    expect(update).toContain("scripts/staging-compose.sh");
    for (const f of ["Caddyfile", "Caddyfile.staging"]) expect(src(f), f).toContain("docker compose up -d --force-recreate caddy");
    expect(src("docker-compose.yml").split("\n").find((l) => l.startsWith("# Update:"))).toContain("docker compose up -d --force-recreate caddy");
    const notaus = src("docs/design/notaus.md"); // Rückweg und spätere Korrektur
    expect(notaus).toContain("docker compose up -d --no-build --no-deps --force-recreate caddy");
    expect(notaus).toContain("&& docker compose up -d --force-recreate caddy`");
  });
});

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const APP_DATEIEN = readdirSync(join(root, "src/app"), { recursive: true, encoding: "utf8" }).map((f) => f.replace(/\\/g, "/"));

describe("Token-Pfade", () => {
  it("jede Route mit Token ist bekannt (kommt eine dazu, hier eintragen und die Protokolle prüfen)", () => {
    const dateien = APP_DATEIEN;
    const routen = [...new Set(dateien.filter((f) => /[.](ts|tsx)$/.test(f) && /\[[^\]]*(token|secret|code|key)[^\]]*\]/i.test(f)).map((f) => f.split("/").slice(0, -1).join("/")))].sort();
    expect(routen).toEqual(["einladung/[token]", "spiel/[token]"]);
  });
});
