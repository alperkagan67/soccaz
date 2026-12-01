# Go-live-Runbook (Einseiter für den Betreiber): Soccaz auf einem eigenen Server

Stand: 2026-11-24 · Verfasser: worker-2 · Status: **Entwurf**, wird bei der Staging-Generalprobe (30.11. bis 2.12.) Schritt für Schritt belegt · Grundlage: `docs/BETRIEB.md`, `docs/design/pilot-staging-checkliste.md`, `docs/design/anbieter-vorlage.md`, `docs/design/google-anmeldung-anleitung.md` · **Werte (Passwörter, Schlüssel) stehen nie hier, nie im Chat, nie im Repository; nur die Namen der Einstellungen.**

Plan: Code-Freeze Fr 27.11., Generalprobe auf Staging 30.11. bis 2.12., Go-live Do 3.12./Fr 4.12. (Puffer 5.12.), Turnier Sa 12.12. Zahlungen sind in Produktion **aus**; Anmeldung mit **Google und Apple** (Apple hinter `APPLE_LOGIN_ENABLED=1`; ohne den Schalter nur Google).

**Anbieter (Nutzerentscheid 2026-11-25): Hetzner Cloud, Standort Nürnberg (NBG1), App und Postgres in Docker Compose auf einem Server; Domain `socaz.de` bleibt vorerst bei ALL-INKL (DNS dort). Hetzner-spezifische Einzelheiten (Firewall, Backups, Restore, Updates, Logs, Kosten, Domain-Umzug) stehen in Abschnitt 12.** Kein Agent bekommt Zugang: Server, Firewall, DNS und Google-Konsole richtet der Nutzer selbst ein.

**Im Notfall zuerst: [`notaus.md`](notaus.md)** (Agenten stoppen, GitHub-Zugang sperren, socaz.de zurücksetzen, Erreichbarkeits-Check).

**Auf Staging gilt für das GANZE Runbook:** wo `docker compose up …` steht, `sh scripts/staging-compose.sh up …` tippen (sonst läuft die Seite ohne Zugangsschutz, noindex und Banner). Dasselbe für die übrigen `docker compose`-Befehle.

Jeder Schritt: **Befehl**, dann **Erwartet**. Stimmt es nicht: **stoppen und melden**, nicht weitermachen.

## 1. Server einrichten auf Hetzner Cloud (ca. 1,5 Std., Nutzer)
**1a Konto und Server** (Hetzner Cloud Console): Projekt „soccaz“ anlegen, Server bestellen: **Standort Nürnberg (NBG1, Deutschland)**, Image **Ubuntu 24.04**, Typ **Staging: CX23** (2 vCPU, 4 GB) und **Produktion: CX33** (4 vCPU, 8 GB; Größen und Preise: Abschnitt 12.1). Ist ein Typ beim Bestellen „nicht verfügbar“, dann **CPX22** (Anbieter-Vorlage). Beim Bestellen: **SSH-Schlüssel hochladen** (den *öffentlichen* Teil; erzeugt **mit Passphrase**; der private bleibt auf Ihrem Gerät), **Backups einschalten**, Namen `soccaz-staging` bzw. `soccaz-prod`.
**1b Firewall** (Console, Firewalls, „soccaz-web“, dem Server zuweisen): **eingehend nur TCP 22, 80 und 443** (IPv4 und IPv6; 22 wenn möglich nur von Ihrer festen Adresse), alles andere gesperrt, **insbesondere 5432 (Postgres)**; ausgehend alles erlaubt. Die Firewall liegt **vor** dem Server und ist der Schutz: Docker veröffentlicht Ports am Server-Programm `ufw` vorbei.
**1c Docker** (per SSH als `root`, einmalig):
```
apt-get update && apt-get install -y docker.io docker-compose-v2 git unattended-upgrades
systemctl enable --now docker
docker compose version
```
Erwartet: eine Versionszeile (Compose 2.x).
**1d Arbeitskonto statt root** (einmalig, als `root`).
**Vorher wissen:** `deploy` bekommt **sudo ohne Passwort** und ist in der Gruppe `docker` (das ist **root-gleich**). Der einzige Schutz ist Ihr **SSH-Schlüssel**: ihn **mit Passphrase** erzeugen (`ssh-keygen -t ed25519`, die Passphrase eingeben, nicht leer lassen) und den privaten Teil nie kopieren oder versenden.
```
adduser --disabled-password --gecos "" deploy
usermod -aG sudo,docker deploy
mkdir -p /home/deploy/.ssh && cp /root/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
echo "deploy ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/deploy && chmod 440 /etc/sudoers.d/deploy
```
**1e SSH absichern** (nur mit Schlüssel, kein root): **erst in einem zweiten Fenster prüfen, dass `ssh deploy@<Server-IP>` funktioniert**, dann als `root`:
```
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sshd -t && systemctl restart ssh
sshd -T | grep -E "^(passwordauthentication|permitrootlogin)"
```
Erwartet: `passwordauthentication no` und `permitrootlogin no`. (Setzt eine Datei unter `/etc/ssh/sshd_config.d/` den Wert anders, ändern Sie dort denselben Eintrag.) Ab jetzt nur noch als `deploy`.
**1f Protokolle begrenzen** (sonst füllen Docker-Logs irgendwann die Platte), als `deploy`. **Nur auf einem frischen Server:** der Befehl **überschreibt** `/etc/docker/daemon.json`; gibt es die Datei schon (`cat /etc/docker/daemon.json`), die beiden Einträge dort **zusammenführen** statt zu überschreiben.
```
echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' | sudo tee /etc/docker/daemon.json
sudo systemctl restart docker
```
(gilt für **neu angelegte** Container: der Start in Schritt 4 legt sie an; wer schon gestartet hat, ergänzt `docker compose up -d --force-recreate`.)
**1g Sicherheitsupdates:** `systemctl is-enabled unattended-upgrades` muss `enabled` zeigen; **kein automatischer Neustart** (Kernel-Updates werden bei einem geplanten Neustart wirksam, Abschnitt 12.5).

## 2. Domain, DNS bei ALL-INKL und HTTPS (TLS)
Die Domain `socaz.de` bleibt **vorerst bei ALL-INKL**; die A-Einträge setzen Sie dort in den **DNS-Einstellungen der Domain** (Kundenmenü „KAS“; die Menünamen können abweichen). **Reihenfolge: `staging.socaz.de` ZUERST, `socaz.de` erst nach dem Go/No-Go (Mi 2.12.).**
1. **Staging:** A-Eintrag `staging` auf die **IPv4-Adresse des Staging-Servers**.
2. **Produktion (erst nach Go/No-Go):** A-Eintrag `socaz.de` (der „Hauptname“, in KAS oft leer oder `@`) auf die IPv4-Adresse des Produktionsservers. **`www` nicht anlegen:** Caddy bedient nur die Adresse aus `SITE_ADDRESS` (kein `www`, kein Zertifikat dafür); eine Weiterleitung steht im Backlog.
3. **TTL auf 300 Sekunden senken, mindestens 24 Stunden VOR dem Go-live** (der alte, längere Wert gilt sonst noch so lange in den Zwischenspeichern); nach ruhigem Betrieb (nach dem 12.12.) wieder auf 3600 oder mehr.
4. **E-Mail nicht anfassen:** A-Einträge berühren `MX`, `SPF`, `DKIM` nicht; **diese Einträge nie ändern oder löschen**. **Ausnahme-Hinweis Google-Domain-Bestätigung:** die Search Console verlangt einen **zusätzlichen** `TXT`-Eintrag (Google-Bestätigungswert) an der Hauptdomain: als **neuen** Eintrag anlegen, den vorhandenen `SPF`-`TXT`-Eintrag **nie überschreiben oder zusammenführen**. Nach jeder DNS-Änderung eine Testmail an eine Adresse der Domain schicken und von dort antworten.
5. **Kein AAAA-Eintrag** (IPv6) vorerst: weniger Fehlerquellen; Hetzner vergibt zwar eine IPv6-Adresse, Caddy und die Firewall würden sie aber ebenfalls bedienen müssen.
Caddy holt das HTTPS-Zertifikat **selbst**, sobald die Adresse auf den Server zeigt **und** die Ports 80 und 443 in der Firewall offen sind (Schritt 1b).
```
nslookup staging.socaz.de
```
Erwartet: die Server-IP. (Warten Sie bei Abweichung, DNS braucht Minuten bis Stunden; zu früh starten erzeugt nur Zertifikatsfehler, kein Schaden.) Für Staging gilt `SITE_ADDRESS=staging.socaz.de` und `APP_URL=https://staging.socaz.de` (Schritt 3).
**Reihenfolge Rechtstexte (Pflicht): Schritt 3 UND 4 (git clone, `.env` mit `OPERATOR_*`, Start) vor dem A-Eintrag, Schritt 5 Prüfpunkt 1 (Staging-Probe mit denselben `OPERATOR_*`-Werten) davor, Prüfpunkt 2 danach.** So ist die Seite nie mit Platzhalter-Impressum unter der echten Adresse erreichbar. Nach dem A-Eintrag folgt Prüfpunkt 2 (Schritt 5) **vor** der Bekanntgabe der Adresse.

## 3. Code holen und Einstellungen anlegen
```
git clone https://github.com/alperkagan67/soccaz.git && cd soccaz
git log --oneline -1
cp .env.example .env && chmod 600 .env && nano .env
```
Erwartet: letzte Zeile ist der **abgestimmte Stand** (Nummer nennt der Task Manager). **Hinweis:** Eine eigene Produktionsvorlage (`.env.production.example`, wie sie `BETRIEB.md` nennt) liegt **nicht** im Repository; `.env.example` ist die einzige Vorlage und enthält Entwicklungswerte. Ersetzen Sie **jeden** Wert durch einen Produktionswert und ergänzen Sie fehlende Namen aus der Tabelle als Zeile `NAME=Wert`; Zeilen, die Sie nicht einordnen können, vor dem Start melden (nicht stehen lassen). In `.env` nur auf dem Server eintragen (Namen):
| Name | Wert |
|---|---|
| `POSTGRES_PASSWORD` | neu erzeugt, siehe 3b |
| `APP_URL` | `https://socaz.de` |
| `SITE_ADDRESS` | `socaz.de` (ohne `https://`) |
| `AUTH_SECRET` | `openssl rand -base64 32` (je Umgebung ein eigener) |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | aus der Google-Anleitung |
| `APPLE_LOGIN_ENABLED` | `1` nur, wenn die Apple-Anmeldung eingerichtet ist (Nutzerentscheid: **Google und Apple**); sonst nicht setzen, dann gilt **nur Google** (Rückfall) |
| `JOB_SECRET` | Zufallswert |
| `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `OPERATOR_EMAIL` | Impressum (Rechtstexte sind Entwürfe, Anwaltsprüfung) |
| **`TURNIER_ONLY`** | **`1` (Pflicht auf Staging UND Produktion, Prüfung 3c):** nur Turniere; die übrigen Bereiche (Spiele, Suche, Hallen, Rangliste, Ligen u. a.) zeigen „Kommt bald“, ihre Live-Kanäle antworten 403. `0` = ausdrücklich alles offen. **Ohne die Variable** bleibt alles offen und die App schreibt beim Start diese Warnung ins Log: `[start] WARNUNG: TURNIER_ONLY ist in Produktion nicht gesetzt (1 = nur Turniere, 0 = alles offen). Pflichtvariable im Betriebsablauf.` Plattform-Admins sehen immer alles (Betrieb, Prüfung). |
| `STRIPE_*`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | **leer lassen**: Zahlungen sind aus. Kein `PAYMENTS_FAKE`. |
Prüfen, ohne Werte zu zeigen (`.env` nie ausgeben oder verschicken):
```
grep -c "^TURNIER_ONLY=1" .env
grep -c "^PAYMENTS_FAKE=" .env
```
Erwartet: `1` und `0`.

**PAUSE-Prüfpunkt: `PAYMENTS_FAKE` ist nicht gesetzt** (Pflicht vor jedem Start und nach jedem Update; Treffer = **STOPP**, nicht starten). Zusätzlich zur `.env` auch die Umgebung des **laufenden** Containers prüfen (nach dem Start, Schritt 4):
```
docker compose exec -T app sh -c 'test -z "$PAYMENTS_FAKE" && echo OK || echo STOPP'
```
Erwartet: `OK`. `STOPP` = Variable aus `.env` und aus Compose-Dateien entfernen, neu starten, erneut prüfen. **Was die Startsperre wirklich tut** (auf Staging genauso): mit `PAYMENTS_FAKE=1` beendet sich die App **nicht**. Der Prozess läuft weiter und beantwortet **jede** Anfrage mit 500 (hinter dem Staging-Zugangsschutz kommt ohne Zugangsdaten vorher 401); die Meldung steht im Log, mit gesetztem `SENTRY_DSN` zusätzlich in Sentry (sie endet mit „Start verweigert“, trotzdem läuft der Container). `docker compose up -d` meldet dabei keinen Fehler, `docker compose ps` zeigt `app` als `Up`, nach etwa 2 Minuten als `(unhealthy)`. Docker startet einen `unhealthy` Container **nicht** neu, und Caddy leitet weiter an ihn. Deshalb nach jedem Start prüfen (Schritt 4):
```
docker compose ps app
docker compose logs app | grep -c "PAYMENTS_FAKE=1 ist in Produktion verboten"
```
Erwartet: `app` ist `(healthy)` (`health: starting` = noch warten und wiederholen; `Up` allein genügt nicht) und `0`. Sonst **STOPP** wie oben.

## 3a. Umgebungsmarke (NUR Staging, einmalig)
Nur auf dem **Staging**-Server, nach dem ersten Start (Schritt 4), **einmal** (der Staging-Seed in Schritt 10 läuft ohne diese Marke nie):
```
sh scripts/staging-compose.sh exec -T db psql -U socaz -d socaz -c "insert into settings (key, value) values ('environment', '\"staging\"'::jsonb) on conflict (key) do update set value = excluded.value"
sh scripts/staging-compose.sh exec -T db psql -U socaz -d socaz -c "select key, value from settings where key = 'environment'"
```
Erwartet: `INSERT 0 1`, dann eine Zeile `environment | "staging"`. **Auf Produktion wird diese Marke nie gesetzt**; dort muss die zweite Abfrage **0 Zeilen** liefern (Prüfpunkt im Go-live).

## 3b. PFLICHT: alle Geheimnisse je Server NEU erzeugen
**UNGETESTET (auf keinem Server ausgeführt).**
Gilt für **Staging und socaz.de**. Jeder Wert wird **neu für diesen Server** erzeugt, **nie** aus der lokalen `.env.local` oder einer Entwicklungsvorlage übernommen und **nie** von Staging nach socaz.de kopiert. Werte stehen nur in der `.env` des Servers (und im Passwortspeicher des Nutzers).
| Name | Woher (je Umgebung ein eigener Wert) |
|---|---|
| `POSTGRES_PASSWORD` | auf dem Server: `openssl rand -hex 32` (hex, weil der Wert in eine Verbindungsadresse eingesetzt wird; Zeichen wie `/` oder `@` zerbrechen sie). Wirkt **nur beim ersten Start** mit leerer Datenbank: also **vor** Schritt 4 setzen |
| `AUTH_SECRET` | auf dem Server: `openssl rand -base64 32` |
| `JOB_SECRET` | auf dem Server: `openssl rand -hex 32` |
| `STAGING_BASIC_AUTH_USER`, `STAGING_BASIC_AUTH_HASH` (nur Staging) | eigenes, neues Passwort; Hash auf dem Server: `docker run --rm -it caddy:2-alpine caddy hash-password` (Eingabe verdeckt), Hash in einfachen Anführungszeichen in die `.env` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | in der Google-Konsole **je Umgebung ein eigener OAuth-Client** (`google-anmeldung-anleitung.md`, Schritt 6) |
| `AUTH_APPLE_ID`, `AUTH_APPLE_SECRET` | Ausnahme: `AUTH_APPLE_ID` (Services ID) ist für beide Umgebungen **gleich**; das Secret wird mit `scripts/apple-client-secret.mjs` **auf dem eigenen Rechner** erzeugt (der private Apple-Schlüssel kommt nicht auf den Server), je Umgebung neu |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (Push) | **bis nach dem 12.12. NICHT eintragen:** Push bleibt aus (Entscheid) |
| `SENTRY_DSN` (falls eingeschaltet, Abschnitt 13.3) | je Umgebung ein eigenes Sentry-Projekt (die App meldet auf Staging **und** Produktion die Umgebung `production`) |
| `RESEND_API_KEY`, `STRIPE_*` | **leer lassen** (Staging: nie ein Mailanbieter) |

Prüfen, ohne Werte zu zeigen (auf **beiden** Servern ausführen und die Kurzzeichen vergleichen):
```
for n in POSTGRES_PASSWORD AUTH_SECRET JOB_SECRET AUTH_GOOGLE_SECRET AUTH_APPLE_SECRET; do printf '%s ' "$n"; grep "^$n=" .env | sha256sum | cut -c1-8; done
```
Erwartet: je Name **verschiedene** Kurzzeichen auf Staging und socaz.de. `e3b0c442` heißt: die Zeile fehlt (bei den Pflichtwerten **STOPP**). Eine Zeile `NAME=` ohne Wert erkennt diese Prüfung nicht: beim Eintragen darauf achten.

## 3c. PFLICHT: `TURNIER_ONLY=1` auf Staging UND socaz.de
**Was die Sperre ist:** `TURNIER_ONLY` ist eine **Anzeige- und Aktionssperre, kein Datenschutz-Schutz**; die Zugriffsregeln der Seiten gelten weiter (was eine Person sehen darf, regeln allein sie).
**UNGETESTET (auf keinem Server ausgeführt).**
**Vor dem Start** (in `~/soccaz`):
```
grep -c "^TURNIER_ONLY=1" .env
```
Erwartet: `1`. **Nach dem Start** (Schritt 4), Staging mit `sh scripts/staging-compose.sh` statt `docker compose`:
```
docker compose exec -T app sh -c 'test "$TURNIER_ONLY" = 1 && echo OK || echo STOPP'
```
Erwartet: `OK`. **Danach im privaten Fenster, NICHT angemeldet** (Plattform-Admins sehen immer alles, eine Prüfung mit Admin-Konto beweist nichts; auf Staging zuerst den Zugangsschutz eingeben):
- [ ] `/suche`, `/spiele`, `/matchmaking`, `/rangliste` zeigen „Dieser Bereich kommt bald. Im Moment gibt es auf Soccaz Turniere.“
- [ ] `/turniere`, `/teams`, `/hilfe` funktionieren normal.

## 3d. Wann wirkt eine Änderung: Neubau oder Neustart?
| Einstellung | Schon beim Build nötig? | Nach einer Änderung |
|---|---|---|
| `TURNIER_ONLY` | **nein** | `docker compose up -d` |
| `APPLE_LOGIN_ENABLED`, `AUTH_APPLE_ID`, `AUTH_APPLE_SECRET` | **nein** | `docker compose up -d` |
| `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `OPERATOR_EMAIL` | **nein** | `docker compose up -d` |
| Zahlungsschalter `payments_enabled`, `card_payments_enabled` (Datenbank, nicht `.env`) | **nein** | sofort, kein Neustart |
| übrige Geheimnisse, `APP_URL`, `SENTRY_DSN` | **nein** | `docker compose up -d` |
| `POSTGRES_PASSWORD` (Ausnahme) | **nein** | **nach dem ersten Start NICHT mehr ändern:** die Datenbank behält das alte Passwort, App und Sicherung bekämen das neue, die Seite fällt aus |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (leer lassen) | **JA** (Build-Argument) | `docker compose up -d --build` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | **nein** (wird zur Laufzeit gelesen) | `docker compose up -d`; **bis nach dem 12.12. nicht eintragen** (Push bleibt aus) |

**Wichtig:** `docker compose restart` liest eine geänderte `.env` **nicht** neu; immer `docker compose up -d` (Staging: `sh scripts/staging-compose.sh up -d`).

## 4. Starten und Migration
**Staging** (mit Zugangsschutz):
```
sh scripts/staging-compose.sh up -d --build
```
**socaz.de** (nur Produktion):
```
docker compose up -d --build
```
Dann auf beiden:
```
docker compose ps
docker compose logs migrate | tail -5
```
Danach die **Startwarnung** prüfen:
```
docker compose logs app | grep -c "TURNIER_ONLY ist in Produktion nicht gesetzt"
```
Erwartet: `0` (Variable ist gesetzt). `1` oder mehr = `TURNIER_ONLY` in der `.env` fehlt: eintragen, neu starten.

Erwartet: `db`, `app`, `caddy`, `backup` laufen, `app` nach spätestens etwa 2 Minuten `(healthy)`; `(unhealthy)` = **STOPP**, `docker compose logs app` ansehen (Docker startet ihn nicht von selbst neu; mögliche Ursache `PAYMENTS_FAKE`, Schritt 3) (`uptime` nur, wenn Sie die optionale Überwachung mit `--profile monitoring` gestartet haben); `migrate` ist beendet (`Exited (0)`). **Die Datenbank-Migrationen laufen automatisch bei jedem Start.** Die Log-Warnung „soccaz_ops existiert nicht“ ist vor dem Rollenmodell (A2, nach dem 12.12.) normal. Keine neuen Migrationen bis zum Turnier.

## 4a. Betriebsregel Produktion: BEIDE Zahlungsschalter AUS
Für das Turnier (12.12.) und bis ausdrücklich anders entschieden gilt: **`payments_enabled` AUS und `card_payments_enabled` AUS.** Beide stehen im Admin-Bereich auf **einer** Seite, `https://socaz.de/admin/einstellungen` (nur Admin): das Häkchen **„Zahlungen einschalten“** (muss leer sein) und der Kasten **„Notabschaltung Kartenzahlung“** (muss „Die Kartenzahlung ist **AUS**“ zeigen). Grund: Ist nur der erste aus und der Kartenschalter an, richten Teile des Kartenwegs weiter Karten ein (Backlog 257); kein Geld fließt, aber die Oberfläche wäre irreführend. Beide Schalter sind ab Werk AUS.

Prüfung auf dem Server (zeigt nur Schlüssel und Wahrheitswert):
```
docker compose exec -T db psql -U socaz -d socaz -c "select key, value from settings where key in ('payments_enabled','card_payments_enabled')"
```
Erwartet: **keine Zeilen** (Standard AUS) oder beide mit `false`. Steht dort `true`: **STOPP**, im Admin-Bereich ausschalten und melden. Einschalten nur nach ausdrücklicher Entscheidung nach dem 12.12.

## 5. Smoke-Test (Gesundheit und Hauptseiten)
**Wo:** ALLE Smoke-Aufrufe (`smoke.mjs`, `smoke-turnier-only.mjs`, auch gegen Staging, auch nach Update, Rollback oder Neustart) laufen **auf dem eigenen Rechner im Projektordner**, nicht in der SSH-Sitzung: der Server hat kein Node.

```
node scripts/smoke.mjs https://socaz.de --turnier-only --zahlungen-aus
```
Erwartet: jede Zeile `OK`, am Ende `Alle Prüfungen bestanden`, Ende-Code 0.

**`--zahlungen-aus`** (Produktion, beide Zahlungsschalter AUS, Schritt 4a): prüft zusätzlich die öffentlich sichtbare Folge: Turnierliste, Hilfe und die erste Turnierseite enthalten **kein Zahlungswort** (Wortliste wie `src/lib/zahlungen-aus.ts`), Liste und Hilfe nennen den Hinweissatz „Die Teilnahmegebühr regelt der Veranstalter außerhalb von Soccaz.“. Ein Turnier **mit** Preis (Altbestand) zeigt Zahlungswörter und löst hier einen Befund aus: prüfen, nicht ignorieren. Die Schalter selbst sind nicht öffentlich prüfbar (nur Schritt 4a). Gilt ab dem Merge der Seitenänderung „Zahlungen AUS“ (PR A); davor schlägt die Prüfung der Hilfe fehl.

**Zweiter Aufruf (Sperrpfade der Betriebsart, nur Produktion mit `TURNIER_ONLY=1`; **nicht** gegen Staging mit Zugangsschutz, dort käme überall 401):**
```
node scripts/smoke-turnier-only.mjs https://socaz.de
```
Erwartet: jede Zeile `PASS`, am Ende `ERGEBNIS: BESTANDEN`, Ende-Code 0. Er prüft ohne Anmeldung: die gesperrten Seiten (`/spiele`, `/matchmaking`, `/suche`, `/hallen`, `/rangliste`, `/mitspieler`, `/ligen`) antworten 200 mit „Kommt bald“ und `noindex` (kein 404), der Live-Kanal `/api/spiele/stream` antwortet 403, `/turniere`, `/hilfe`, `/impressum`, `/teams` bleiben offen. **Nicht für Staging mit Zugangsschutz:** dieses Skript kennt kein Passwort (alle Zeilen `FAIL`, Status 401); dort nur `smoke.mjs` mit `SMOKE_BASIC_AUTH` und die Sperrpfade einmal von Hand im Browser öffnen. (Prüft `/api/health`, Anmeldeseite, `/turniere`, `/impressum`, `/robots.txt` und mit `--turnier-only` die „kommt bald“-Seite unter `/spiele`.) Zusätzlich prüft es, dass `/anmelden` **keinen Dev-Login** zeigt (in Produktion und Staging darf es ihn nie geben). Ist die Apple-Anmeldung eingeschaltet (`APPLE_LOGIN_ENABLED=1`), rufen Sie mit `--apple` auf: dann **muss** der Apple-Knopf da sein, sonst darf er **nicht** da sein. Das Skript braucht nur Node 22 (`node -v`); es nutzt keine Schlüssel.
**Hinweis 404:** Die Prüfung auf „nicht gefunden“ gilt nur für unbekannte **Pfade** (Status 404). Eine unbekannte **ID** (`/spiele/<id>`, `/teams/<slug>`) liefert „Seite nicht gefunden“ mit Status 200 und `noindex` (Cache Components, Backlog 264), ein unbekanntes oder nicht zugängliches Turnier die neutrale Einladungsseite mit Status 200: das ist gewollt und kein Smoke-Fehler.

**Rechtstexte-Prüfung (PFLICHT, zwei Prüfpunkte, jeder mit Befehl und Erwartet):**

1. **Staging-Probe, VOR dem A-Eintrag** (mit denselben `OPERATOR_*`-Werten wie später in Produktion; Zugangsschutz über `SMOKE_BASIC_AUTH`):
```
node scripts/smoke.mjs https://<Staging-Adresse> --go-live
```
Erwartet: die Zeilen `Go-live: …` für `/impressum`, `/datenschutz` und `/agb` sind `OK`, **kein** `FEHLER` (kein `[PLATZHALTER: Name|Anschrift|E-Mail …]`, kein `[ENTWURF …]`-Satz), Ende-Code 0. Grün ist **Voraussetzung für den A-Eintrag** (Schritt 2).

2. **Produktion, NACH dem A-Eintrag und VOR der Bekanntgabe der Adresse** (Einladungen, Link an Teilnehmer, Social Media; die DNS-Einträge stehen dann schon, das https-Zertifikat holt Caddy erst **nach dem A-Eintrag**, aber niemand kennt die Adresse):
```
node scripts/smoke.mjs https://socaz.de --go-live
```
Erwartet: wie oben, Ende-Code 0. Meldet das Skript zuerst nur **NICHT ERREICHBAR**: 2 bis 5 Minuten warten (Caddy holt das Zertifikat nach dem A-Eintrag) und wiederholen. Erst ein **echtes `FEHLER`** (Platzhalter oder Entwurf) heißt: Adresse **nicht** bekanntgeben, `OPERATOR_*` bzw. Bestätigung nachholen, neu starten, erneut prüfen.

Die übrigen Platzhalter (Steuer-ID, Streitbeilegung, Aufsichtsbehörde) erscheinen als `HINWEIS` bis zur Rechtsprüfung. Die Rechtsaussagen bestätigt der Nutzer, kein Agent.

## 5a. Turnierablauf prüfen (Handarbeit im Browser; schreibend nur auf Staging)
Das Smoke-Skript prüft nur, was ein Gast **lesend** sieht. Die Turnierwege unten brauchen eine Anmeldung und schreiben Daten: **auf Staging** (Generalprobe) durchspielen, in **Produktion nur ansehen, nie auslösen**. Deshalb gibt es dafür **keine** Smoke-Punkte (ein Skript würde in Produktion Turniere anlegen oder schließen).
| Weg | Staging (durchspielen) | Produktion (nur ansehen) | Erwartet |
|---|---|---|---|
| **Gratis-Turnier anlegen** (seit #384) | Als Veranstalter `/app/turniere/neu`: Formular **ohne Preisfeld**, Hinweis „Das Turnier ist auf Soccaz kostenlos. Die Teilnahmegebühr regelt der Veranstalter außerhalb von Soccaz.“ (beide Sätze), Teamlimit bis 16, Vorschlag für den Anmeldeschluss **4 Tage vor dem Beginn**; Turnier anlegen | Formular öffnen und **nicht absenden** (das echte Turnier legt der Veranstalter am Go-live-Tag an, Plan 3.12./4.12.) | Das neue Turnier steht in `/turniere`, ohne Preis, Status „Anmeldung offen“ |
| **Kein Auto-Absagen, Erinnerung** (seit #384) | Turnier bleibt nach dem Anmeldeschluss bestehen (Gratis: keine automatische Absage); der **Veranstalter** (nicht die Captains) bekommt **24 Stunden vor dem Start** die Erinnerung „Das Turnier beginnt bald“ (Inhalt: wie viele Teams angemeldet und bereit sind, mit den bereiten Teams starten oder absagen) | nichts auslösen; am Tag davor in der **Glocke des Veranstalters** nachsehen | Erinnerung ist beim Veranstalter angekommen; Turnier ist nicht abgesagt |
| **Anmeldeschluss: „Anmeldung schließen und mit den N bereiten Teams starten“** (seit #384) | Veranstalter: der Knopf erscheint, sobald **mindestens 4 Teams** vollzählig sind und noch Plätze frei sind oder Teams nicht bereit sind; Rückfrage lesen („Teams, deren Kader nicht vollzählig ist, sind nicht dabei. Danach erscheint der Spielplan.“), bestätigen | Knopf **nur ansehen** (Beschriftung und Zahl N prüfen), **nicht klicken**; geklickt wird er einmal, am Turniertag, vom Veranstalter | Das Bracket (Spielplan) erscheint **erst nach** dem Schließen; Teams ohne vollzähligen Kader sind entfernt; im Audit steht der Vorgang |
| **Privates Turnier, Gast ohne Token** (seit PR 3) | Den Turnier-Link OHNE `?t=…` und mit einem falschen Token als Gast und als eingeloggter Fremder öffnen | nur ansehen | Neutrale Seite **„Dieser Einladungslink ist ungültig oder abgelaufen.“**, kein Turniername, kein Bracket, kein Link mit Token; mit dem richtigen Link die normale Seite. Ein unbekannter Link zeigt dieselbe Seite |
| **Spielplan** (Spielzeit + Puffer) | Als Veranstalter ein Turnier anlegen: Felder „Spielzeit pro Spiel“ (Standard 15) und „Puffer zwischen den Spielen“ (Standard 5) mit Live-Hinweis zur Plandauer; Turnierseite nach dem Start des Brackets ansehen | Formular nur ansehen; die Turnierseite des echten Turniers am Turniertag ansehen | **Slot = Spielzeit + Puffer = 20 Minuten**; die Turnierseite nennt „Ende des Plans“ und je Block „von bis Uhr · Puffer“; ist die gebuchte Hallenzeit zu kurz, steht ein **Hinweis für den Veranstalter** (kein Abbruch, der Plan bleibt) |
| **Kampflos werten** (seit PR C, #387) | siehe Abschnitt 11.2; auf Staging mit einem Test-Spiel durchspielen | nicht auslösen | Gegner rückt weiter, Ergebnis 3:0, Audit-Eintrag |
| **Abpfiff** (seit PR C, #387) | Auf der Spielseite eines Turnierspiels der Abschnitt **„Abpfiff“** mit **einer** Hauptaktion: als Veranstalter/Admin ist das Ergebnis **sofort endgültig** („Endgültig beenden“), als Team-Admin wird es **gemeldet** und das andere Team bestätigt („Ergebnis melden“); bei **Unentschieden im K.-o.-Spiel** entscheidet das Siebenmeterschießen, der Veranstalter trägt den Sieger ein | Spielseite **nur ansehen**; Abpfiff nur am Turniertag, vom Veranstalter | Spiel steht auf beendet, Sieger rückt im Bracket weiter; Fehlertexte sind verständlich (kein Rohtext) |

**Turnier OHNE Partnerhalle anlegen** (Staging und Produktion): im Feld „Partnerhalle“ **nichts wählen** (das Feld erscheint nur bei eingeschaltetem Kartenschalter), Halle und Adresse als Text unter **„Spielort“**. Angelegt wird erst, wenn die Zahlungsschalter AUS sind (4a).

**Direkt nach dem Anlegen prüfen:** auf der **Turnierseite** (nicht in der Liste) muss **„kostenlos“** stehen. Fehlt es, hat das Turnier einen Preis; er lässt sich nicht ändern, auch späteres Ausschalten macht es nicht kostenlos: Schalter nach 4a prüfen, **„Turnier absagen“**, neu anlegen. Sonst droht die automatische Absage: Ein Turnier **mit** Preis wird bei **beiden Schaltern AUS** zur Frist (48 Stunden vor dem Start, bei Anlage mit weniger Vorlauf 1 Stunde) abgesagt, wenn der Spielplan bis dahin nicht steht. Ein kostenloses Turnier wird **nie** automatisch abgesagt.

**Reihenfolge Generalprobe:** erst seeden (Abschnitt 10a, falls vorhanden), dann die echten Teams „vollzählig“ melden; danach „Anmeldung schließen“; danach Spiele mit Abpfiff beenden, ein Spiel mit „Entscheiden“ (11.1) überschreiben, ein Spiel kampflos werten (ab Merge). Ergebnis ins Testprotokoll (Generalprobe-Plan, Abschnitt 8).

## 6. Admin 1 festlegen (einmalig)
1. **Einmal mit Google anmelden** (Admin 1 ist eine Google-Adresse) (`https://socaz.de/anmelden`), damit das Konto existiert.
2. Konto zum Admin machen (Adresse nur als Wert am Server eintragen):
```
docker compose exec db psql -U socaz -c "update users set role='admin' where email='<ihre-google-adresse>'"
read -r -s OWNER_EMAIL; export OWNER_EMAIL     # Adresse verdeckt eingeben, Eingabe mit Enter beenden
docker compose run --rm -e OWNER_EMAIL migrate node scripts/set-owner.mjs
docker compose run --rm -e OWNER_EMAIL migrate node scripts/set-owner.mjs --yes
unset OWNER_EMAIL; history -c
```
Erwartet: der Trockenlauf nennt nur Host und Datenbankname, `--yes` meldet Erfolg. (Der Aufruf über den `migrate`-Dienst ist eine **Annahme**: bei der Generalprobe belegen; sonst `BETRIEB.md`, „Admin 1 festlegen“. Die Adresse steht dank verdeckter Eingabe nur einmal im SQL-Befehl; deshalb danach `history -c`.)

## 6a. Apple-Anmeldung (nur falls eingeschaltet: `APPLE_LOGIN_ENABLED=1`)
Das **Apple-Client-Secret läuft ab** (Apple erlaubt höchstens 6 Monate). **Erneuerung spätestens alle 5 Monate.** Tragen Sie das **Ablaufdatum** in der Betriebsdoku ein (`docs/BETRIEB.md`, Abschnitt „Apple-Anmeldung“, Zeile „Client-Secret gültig bis: <Datum>“) und legen Sie sich **zwei Kalendereinträge** an: 4 Wochen vor Ablauf und am Tag vor Ablauf. Läuft das Secret ab, schlägt die Apple-Anmeldung still fehl (Google bleibt unberührt). Prüfung nach der Erneuerung: Smoke-Test mit `--apple` und eine echte Anmeldung.

## 7. Sicherung (Backup) und Wiederherstellungsprobe
**Ein Sicherungslauf (auch `once`) löscht in `~/soccaz/backups` Dateien, die älter als 14 Tage sind:** Kopien, die bleiben sollen (auch zurückgeholte von der Box), **außerhalb** von `backups` aufbewahren, z. B. in `~/box-kopien`.
- Läuft automatisch: täglich 03:30 UTC, 14 Tage in `./backups`. Sofort: `docker compose exec backup sh /backup-loop.sh once`; Erwartet: neue Datei `backups/socaz-…sql.gz`.
- **Sofortsicherung nur mit `docker compose exec`** (im laufenden Container), **nie mit `docker compose run`**: das startet einen **zweiten** Container im selben Ordner `backups`, der mit der laufenden Schleife zusammenstoßen und deren Zwischendateien anfassen kann. Weil der Dienst einen festen Startbefehl hat, würde `run backup sh /backup-loop.sh once` sogar eine **zweite Dauerschleife** starten statt einmal zu sichern.
- **Vor dem Go-live einmal** die Wiederherstellung testen: `sh scripts/restore-test.sh`; Erwartet: Zahlen für Tabellen und Nutzer, kein Fehler.
- **Zweites Ziel (Hetzner Storage Box), Server-Backup und Wiederherstellungsprobe mit Skript: Abschnitt 12.3 und 12.4.**

## 8. Rollback (zurück auf den vorigen Stand)
Ausführlich, mit gemerktem Image und Datenbank-Fall: [`notaus.md`](notaus.md), Abschnitt 3 (die Vorbereitung dort gehört **vor jeden** Deploy).
Erwartet: Smoke-Test (Schritt 5) wieder grün. **Datenbankänderungen gehen nur vorwärts:** vor jedem Update eine Sicherung ziehen (Schritt 7). Notfall Datenbank: **nur** nach [`notaus-wiederherstellen.md`](notaus-wiederherstellen.md).
**Achtung vorher:** ein Rückfall auf einen Stand **vor** dem Backup-Fix aktiviert mit dem folgenden Befehl wieder das alte Skript, das gescheiterte Dumps speichert (dann jede Sicherung prüfen, 13.2). **Hat sich `scripts/backup-loop.sh` geändert** (nach jedem Stand-Wechsel im Zweifel einfach ausführen): `docker compose up -d --force-recreate backup`, sonst sichert weiter das alte Skript (Prüfung und Begründung: 12.3; UNGETESTET).

## 9. Update im Betrieb
**PAUSE: ab Do 10.12. bis nach dem Turnier KEIN Update, kein `git pull`, kein Build, kein Neustart (Abschnitt 13.1).** Nach dem Code-Freeze nur Fehlerbehebungen, jede mit Sicherung davor. **Auf Staging** in allen Befehlen dieses Abschnitts `sh scripts/staging-compose.sh` statt `docker compose`.

**Nach jedem Update und jedem Rollback auch** `docker compose up -d --force-recreate caddy` (Staging: `sh scripts/staging-compose.sh`), sonst liest der laufende Caddy ein geändertes `Caddyfile` nicht. Näheres und Prüfpunkte: Abschnitt 14. UNGETESTET auf einem Server.

**Vorprüfung vor dem Deploy der Spielplan-Änderung (Spielzeit 15 + Puffer 5):** laufende Altturniere würden einen anderen Plan anzeigen als ihre Spielzeilen. Auf dem Server (zeigt nur eine Zahl):
```
docker compose exec -T db psql -U socaz -d socaz -c "select count(*) from tournaments where bracket_generated_at is not null and status in ('running', 'payment')"
```
Erwartet: `0`. Bei mehr: nicht deployen, melden (Turnier zu Ende spielen lassen oder auf Staging neu aufsetzen).

**Vor jedem Update:** die Vorbereitung aus [`notaus.md`](notaus.md), Abschnitt 3 (Stand, Image und geprüfte Sicherung merken). Dann `git switch main && git pull && docker compose up -d --build`, danach Smoke-Test.

**Hat sich `scripts/backup-loop.sh` geändert** (nach jedem Stand-Wechsel im Zweifel einfach ausführen): `docker compose up -d --force-recreate backup`, sonst sichert weiter das alte Skript (Prüfung und Begründung: 12.3; UNGETESTET).

## 9a. Turniertag: Ergebnis falsch eingetragen
**Entscheidungsbaum: siehe Abschnitt 11.1** (eine Quelle). Eine Ergebnis-Korrektur NACH der Finalisierung gibt es bis nach dem 12.12. nicht in der Oberfläche (Elo, Statistik, Abzeichen, Ligatabellen und das Bracket lassen sich nicht zurückrechnen; Backlog 262). **Vorbeugung:** der Veranstalter trägt Endergebnisse nur über den Dialog „Endergebnis eintragen“ ein (große Anzeige „A 3 : 2 B“, „endgültig“) oder über „Abpfiff“; ein Team, das nicht antritt, wird mit „Kampflos werten“ (3:0) gewertet.

## 10. Staging ist anders
Staging nur mit `sh scripts/staging-compose.sh …` starten (Zugangsschutz, Banner, noindex); nur Stripe-Testschlüssel; nie auf dem Produktionsserver. Vollständiger Ablauf: `pilot-staging-checkliste.md`.

**Offsite-Lauf auf Staging auslassen. NUR auf Staging ausführen, NIE auf dem Produktionsserver** (die Befehle beenden dort sonst die Fremdkopien, ohne Meldung). Als `deploy` die Cron-Zeile entfernen **und** das alte Skript löschen (sonst läuft eine früher installierte, löschende Fassung weiter oder wird von Hand erneut gestartet):
```
crontab -l 2>/dev/null | grep -v soccaz-offsite.sh | crontab -
sudo rm -f /usr/local/bin/soccaz-offsite.sh
crontab -l | grep -c soccaz-offsite.sh
```
Erwartet: `0`.

**Veranstalter-Recht entzogen:** Entzug des Veranstalter-Rechts stoppt keine laufenden Turniere; zum Stoppen: Turnier absagen (Admin). Die Rechte im Turnier hängen am Veranstalter des Turniers, das Plattform-Recht steuert nur das Anlegen neuer Turniere.

## 10a. Staging-Seed für die Generalprobe (Teams 3 bis 6, nur Staging)
Für das Gratis-Turnier mit 6 Teams sind Teams 1 und 2 **echte** Konten; Teams 3 bis 6 legt `scripts/staging-seed.mjs` mit **erfundenen** Konten an (`probe-t3-s1@staging.invalid` …, Namen „Probe Konto T3-1“, Teams „Probe-Team 3“ bis „Probe-Team 6“; `.invalid` ist nie zustellbar, es wird nie Post verschickt). Das Skript hat eine **eigene Sperre** und verweigert ohne Umgebungsmarke (Schritt 3a), bei `APP_URL` = `socaz.de` oder `www.socaz.de` und ohne ausdrückliche Bestätigung. Ein Staging unter einer Unteradresse (z. B. `staging.socaz.de`) ist erlaubt.
**Vorher lesen:** erst die echten Teams anmelden, dann seeden, **danach** erst „vollzählig“ melden (Begründung unten). Auf Staging darf **kein Mailanbieter** konfiguriert sein. Eine Staging-Sicherung **nie** in Produktion einspielen.
```
sh scripts/staging-compose.sh run --rm -e APP_URL=https://<staging-adresse> -e STAGING_SEED_CONFIRM=ja-staging-seed migrate node scripts/staging-seed.mjs --turnier <turnier-id>
```
Erwartet: je Team eine Zeile „… 5 Konten, im Turnier angemeldet und bereit“ und am Ende „Fertig: 20 erfundene Konten (@staging.invalid, nie zustellbar), 4 Teams.“. Ohne `--turnier` entstehen nur Konten und Teams. `--turnier` verlangt ein **Gratis-Turnier** (Hallenkosten **genau 0**; ein Altturnier ohne Preisangabe zählt nicht) in der Anmeldung mit mindestens vier freien Plätzen. **REIHENFOLGE (wichtig):** erst die Teams anmelden lassen, **dann seeden, DANACH** melden die echten Teams 1 und 2 „vollzählig“: das **letzte** „vollzählig“ löst den Preisschritt und damit das Bracket aus. Der Seed setzt „vollzählig“ direkt in der Datenbank und ruft die Turnierlogik nicht auf; sind echte Teams schon vollzählig, **verweigert** das Skript (Meldung „erst den Seed laufen lassen“): ein echter Captain nimmt „vollzählig“ zurück (aus und wieder an), dann seeden. Sonst startet das Bracket nie von selbst und „Anmeldung schließen“ meldet, dass alle Plätze belegt sind. Die vier Teams stehen dann auf „vollzählig“ und „Bereit“ (**Annahme**, bei der Generalprobe belegen: der Ablauf der echten Captains danach bis zum Bracket). Aufräumen nach der Probe: dasselbe mit `--clean` statt `--turnier`; **sobald mit den Probe-Teams Turnierspiele gespielt wurden, scheitert `--clean`** (Datenbank-Verweise, nichts geht verloren): dann die gesamte Staging-Datenbank zurücksetzen oder den Server nach der Generalprobe löschen. Eine Staging-Sicherung darf **nie** in Produktion eingespielt werden (sie enthält die Marke). **Mail:** Die erfundenen Konten (`@staging.invalid`) bekommen In-App-Benachrichtigungen; auf **Staging darf kein Mailanbieter konfiguriert sein** (keine Zugangsdaten eines Mailanbieters in die Staging-`.env`), sonst gäbe es Fehlzustellungen und eine schlechtere Reputation des Absenders. Gibt es später einen Mailversand (Backlog 211), muss er auf Staging aus sein oder `.invalid`-Adressen verwerfen, ohne zu senden. Verweigert das Skript („Staging-Seed verweigert: …“), **nichts umgehen**: Marke, Adresse oder Bestätigung prüfen und melden.

## 10b. PFLICHT vor dem Turniertag: zweiter Plattform-Admin ohne Beteiligung
**Pflichtpunkt (bis spätestens Mi 9.12., vor dem Freeze):**
- [ ] Es gibt **mindestens einen ZWEITEN Plattform-Admin** (zusätzlich zu Admin 1), der **zu keinem Team im Turnier gehört** (weder Mitglied noch Turnier-Kader), und er **kann sich anmelden**.

**Warum:** In Spielen eines eigenen Teams darf niemand entscheiden, auch nicht der Veranstalter oder ein Admin (Ergebnis, Abpfiff, Golden Goal, Neunmeter, Kampflos). Ohne unbeteiligten Admin kann ein solches Spiel stehen bleiben.

**Anlegen:** Die Person meldet sich **einmal** an (damit das Konto existiert). **Admin 1** öffnet `/admin/nutzer`, sucht die Person und wählt bei „Rolle“ **Admin** (nur Admin 1 darf Rollen vergeben).

**Prüfweg:**
1. Die Person meldet sich **auf dem Gerät, das sie am Turniertag dabei hat**, an und öffnet `/admin`: die Seite erscheint (keine Ablehnung).
2. Auf dem Server die Zahl der **unbeteiligten** Admins abfragen (nur Zahlen, keine Namen; `<turnier-id>` ist die **UUID** aus der Turnier-Adresse, **ohne** `?t=…` bei privaten Turnieren). Produktion mit `docker compose`; auf **Staging/Generalprobe** beginnt der Befehl stattdessen mit `sh scripts/staging-compose.sh exec -T db`:
```
docker compose exec -T db psql -U socaz -d socaz -v tid=<turnier-id> <<'SQL'
select u.is_owner as admin_1, count(*) from users u where u.role = 'admin' and u.banned_at is null
  and not exists (select 1 from tournament_players p where p.tournament_id = :'tid' and p.user_id = u.id)
  and not exists (select 1 from team_members m join tournament_teams t on t.team_id = m.team_id where t.tournament_id = :'tid' and m.user_id = u.id)
group by u.is_owner;
SQL
```
Erwartet: eine Zeile mit `admin_1 = f` und einer Zahl **ab 1**. Fehlt sie, ist der Pflichtpunkt **nicht erfüllt**.
3. **Nach der letzten Anmeldung eines Teams** (und wenn sich ein Kader ändert) Schritt 2 wiederholen.

## 11. Am Turniertag: falsches Ergebnis, Kampflos, Rückzug (Entscheidungsbaum)
**Grundregel:** **Kein Agent ändert Produktionsdaten** (kein SQL, kein Skript, kein „kurz geradeziehen“). Korrekturen macht der **Veranstalter in der Oberfläche** oder der **Nutzer als Admin 1**; jeder Eingriff steht im Protokoll (Audit). Im Zweifel: **nichts anfassen**, Stand notieren, melden.

### 11.1 Ergebnis falsch eingetragen
| Lage | Wer | Vorgehen | Erwartet |
|---|---|---|---|
| **(1) Das Ergebnis ist noch nicht endgültig** (ein Captain hat gemeldet, das andere Team hat noch nicht bestätigt, oder es gibt einen Widerspruch; das Spiel steht nicht auf „beendet“) | **Veranstalter** (oder Admin 1) | Spielseite des Spiels öffnen (aus dem Bracket), Kasten **„Veranstalter-Entscheidung (für Plattform-Admins ohne Turnier: Plattform-Entscheidung)“**: richtigen Spielstand eintragen, **Begründung** (mindestens 3 Zeichen), **„Endgültig entscheiden“** | Das Spiel zeigt den Endstand, der Sieger rückt im Bracket weiter; im Audit steht „result.decide“ mit altem und neuem Stand. Die Planzeit ist nur ein Richtwert: wer entscheiden darf (Veranstalter, Admin), darf **jederzeit**, auch vor dem geplanten Anstoß |
| **(2) Das Ergebnis ist schon endgültig** (bestätigt, entschieden oder nach 48 Stunden automatisch bestätigt) **und das Folgespiel ist noch nicht gespielt** | **Nutzer als Admin 1** entscheidet das Vorgehen | **Nicht selbst herumklicken.** Die Oberfläche hat dafür **keinen** Korrekturweg. Stand notieren (Spiel, falscher und richtiger Stand, Uhrzeit), melden; Admin 1 entscheidet mit dem Task Manager, ob das Folgespiel mit dem notierten richtigen Stand gespielt wird (Anzeige weicht dann ab) oder wartet. **Kein Agent ändert Daten.** | Entscheidung mit Datum im Testprotokoll/Turnierprotokoll |
| **(3) Notfall: die Spielstand-Anzeige stimmt nicht, das Turnier läuft weiter** | **Veranstalter** | Den **richtigen** Stand **extern notieren** (Zettel, Foto der Turnierseite oder der Hallenanzeige; eine eigene Tafel-Seite gibt es nicht, die Tafeluhr ist Teil der Turnierseite) und das Turnier **auf Basis des notierten Stands** weiterführen. **Korrektur nach dem Turnier.** | Notizliste vollständig; nach dem Turnier meldet der Veranstalter sie dem Task Manager |
**Echte Korrektur** eines endgültigen Ergebnisses (mit Rückrechnung von Elo, Statistik, Abzeichen und Folgespiel) gibt es **erst nach dem 12.12.** (Backlog); bis dahin gilt (2) und (3).

**Eigenes Team:** Gehört der Veranstalter (oder Admin) zu einem der beiden Teams, kann er in diesem Spiel weder Ergebnis noch Golden Goal/Neunmeter noch Kampflos eintragen; das macht ein **Plattform-Admin ohne Bezug zu beiden Teams** (Admin 1 anrufen).

### 11.2 Kampflos werten (Gegner ist nicht erschienen)
**Vorher:** kurz abwarten (vereinbarte Wartezeit) und beide Captains fragen. **Seit PR C (#387) vorhanden.** Im Bracket am Spiel **„Kampflos werten“** aufklappen, dann **„<Team> gewinnt kampflos (3:0)“** wählen und die Rückfrage bestätigen. **Erwartet:** Ergebnis 3:0, der Gegner rückt weiter, Audit-Eintrag. Fällt der Knopf aus, geht es notfalls mit 11.1 (1) (Ergebnis 3:0, Begründung „kampflos“).

### 11.3 Team zieht zurück
- **Vor dem Start des Brackets** (Gratis-Turnier): das Team wird **entfernt** (Captain: „Team abmelden“ in der Turnierseite, oder der **Veranstalter** nimmt es heraus; nach dem **Anmeldeschluss** kann der Veranstalter keine Teams mehr ersetzen, dann **„Anmeldung schließen“**, damit mit den angemeldeten Teams, mindestens 4, gespielt wird). Erwartet: das Team steht nicht mehr in der Liste, die übrigen Teams sehen es; im Audit „tournament.withdraw“.
- **Nach dem Start des Brackets** gibt es **keine Abmeldung mehr** („Nach dem Start ist keine Abmeldung mehr möglich“). Zieht ein Team dann zurück: für **kommende** Spiele **Kampflos werten** (11.2); bereits gespielte Spiele bleiben stehen.

## 12. Betrieb auf Hetzner Cloud (Nutzerentscheid 2026-11-25)
Alle Preise **netto** aus den öffentlichen Hetzner-Seiten, Abruf 2026-11-24/25; sie ändern sich, vor der Bestellung auf der Seite prüfen. Angaben, die ich nicht belegen konnte, sind als „vor der Bestellung prüfen“ markiert.

### 12.1 Server und Kosten
| Posten | Staging (`soccaz-staging`) | Produktion (`soccaz-prod`) | Quelle |
|---|---|---|---|
| Typ | **CX23**: 2 vCPU, 4 GB, 40 GB NVMe, **5,99 €/Monat** | **CX33**: 4 vCPU, 8 GB, 80 GB NVMe, **8,99 €/Monat** (Größe laut `groesse-turnier-12-12.md`: 4 vCPU/8 GB für den Turnierzeitraum) | hetzner.com/cloud/cost-optimized |
| Standort | NBG1 (Nürnberg) | NBG1 (Nürnberg) | gleiche Seite: CX23/CX33 in NBG1 und HEL1 gelistet |
| Ausweichtyp | CPX22 (2 vCPU, 4 GB, 80 GB): 19,99 € (NBG1) | CPX22 | hetzner.com/cloud/regular-performance |
| Server-Backup (täglich, 7 Plätze) | ab 1,098 €/Monat | ab 1,098 €/Monat | wie oben („Backups, ab“; Prozentsatz nicht angegeben) |
| Snapshot (manuell) | 0,0143 €/GB/Monat | 0,0143 €/GB/Monat | wie oben |
| Storage Box **BX11** (1 TB, zweites Ziel der Datenbank-Sicherung) | 3,20 €/Monat netto, keine Mindestlaufzeit, Standort Deutschland wählbar | (eine Box genügt; Staging nur in einen **eigenen** Ordner, 12.3) | hetzner.com/storage/storage-box |
| Öffentliche IPv4 | laut Hetzner-Doku 0,50 €/Monat netto: **vor der Bestellung prüfen**, ob im Serverpreis enthalten | dto. | docs.hetzner.com |
**Rechnung (Mindestsumme, netto, ohne IPv4 und Snapshots):** 5,99 + 8,99 + 2 × 1,10 + 3,20 ≈ **20,40 €/Monat**. Die Typen CX23/CAX11/CX33 zeigten auf der Seite „currently unavailable“ (Stand 2026-11-24): bei der Bestellung prüfen, sonst CPX22. Größe ändern geht (kurzer Neustart): nur für die Turniertage größer, danach zurück.

### 12.2 Netz: nur 22, 80, 443; Postgres nie öffentlich
Prüfung auf dem Server (zeigt nur Zeilen zu den Ports):
```
docker compose ps
sudo ss -ltnp | grep -E ':(5432|3000)\b' || echo "kein Postgres/App-Port am Server offen"
```
Erwartet: im `docker compose ps` hat `db` **keine** veröffentlichte Adresse (`5432/tcp` ohne `0.0.0.0`), `app` ebenfalls nicht (nur `caddy` zeigt 80/443); die zweite Zeile meldet „kein Postgres/App-Port am Server offen“. **Von außen** (von Ihrem Rechner): `nc -vz <Server-IP> 5432` muss **abbrechen/timeout**, `nc -vz <Server-IP> 443` verbunden. Uptime Kuma (optional) lauscht nur auf `127.0.0.1:3001`.

### 12.3 Sicherungen: drei Ebenen
1. **Hetzner-Server-Backup** (täglich, 7 Plätze): in der Console beim Server „Backups“ einschalten. Das ist eine Kopie der ganzen Platte (absturzkonsistent), kein Ersatz für 2.
2. **Täglicher `pg_dump`** (Compose-Dienst `backup`, 03:30 UTC, 14 Tage in `~/soccaz/backups`, mit Manifest): Schritt 7.
3. **Zweites Ziel: Hetzner Storage Box** (unabhängig vom Server). Einrichtung (Nutzer, einmalig):
   - In der Hetzner-Konsole eine **Storage Box BX11** bestellen, **Standort Deutschland**, in den Einstellungen **„SSH Support“ einschalten** (aktiviert den Zugang auf **Port 23**; Port 22 kann nur SFTP/SCP; rsync läuft über SSH auf Port 23, laut Hetzner-Doku, bei der Einrichtung prüfen).
   - Auf dem Server einen **eigenen Schlüssel** nur dafür: `ssh-keygen -t ed25519 -f ~/.ssh/storagebox_ed25519 -N ""`; den öffentlichen Teil bei der Storage Box hinterlegen (Hetzner-Doku „Storage Box: SSH-Schlüssel“, Port 23, Befehl `install-ssh-key`). Einmal von Hand verbinden, um den Server-Fingerabdruck zu bestätigen: `ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXXX@uXXXXXX.your-storagebox.de ls` (**`uXXXXXX` ist ein Platzhalter für Ihren Benutzernamen**; nie in Chat oder Repository).
   - Das Skript: Block unten (auf dem Server, nicht im Repository). Er **kopiert nur Neues**: er **löscht auf der Box nie und überschreibt nie**.

**VOR dem Block, auf einem neuen oder aus einem Hetzner-Backup wiederhergestellten Server:** den Auftrag anhalten bzw. noch nicht einrichten (`crontab -l 2>/dev/null | grep -v soccaz-offsite.sh | crontab -`). Der Block startet den Lauf **sofort**. Ein neuer Server hat zunächst **keine** Sicherung; sobald eine entsteht, bevor eingespielt ist (der Wiederherstellen-Block sichert vorher den jetzigen, leeren Stand; ebenso der Lauf um 03:30 UTC), ist sie **leer** und läge als neueste Datei auf der Box. Die leere Sicherung aus dem Wiederherstellen-Block wird auch später noch mitkopiert (an der Größe erkennbar). **Erst** nach dem Einspielen `docker compose exec -T backup sh /backup-loop.sh once </dev/null`, **dann** den Auftrag einrichten.

**Schon eine ältere Fassung installiert?** Das Skript kommt **nicht** mit `git pull`, und die ältere Fassung **löscht** auf der Box, was lokal fehlt (ihre Meldung „siehe … Offsite bricht wegen Box-Bestand ab“ verweist auf einen Abschnitt, den es nicht mehr gibt: auch dann neu installieren). Den Block erneut ausführen (er überschreibt die installierte Fassung; `uXXXXXX` wieder durch Ihren Benutzernamen ersetzen), **spätestens bis Mi 9.12.**

**VOR dem Block, auf Staging:** Staging darf **nie** in den Produktionsordner kopieren (gleiche Dateinamen, nichts wird dort je gelöscht, ein Staging-Dump könnte beim Neuaufbau in Produktion landen). Entweder den Block auf Staging **gar nicht** ausführen **und dann einen vorhandenen Auftrag entfernen** (sonst läuft eine ältere, löschende Fassung weiter gegen den Produktionsordner): `crontab -l 2>/dev/null | grep -v soccaz-offsite.sh | crontab -`, Kontrolle `crontab -l | grep -c soccaz-offsite.sh` = `0`. Oder **vor dem Einfügen** die Zeile `DEST=` ändern auf `DEST="$HOST:soccaz-backups-staging/"`.

**UNGETESTET auf dem Server und gegen die Storage Box.** `uXXXXXX` ersetzen:
```
sudo tee /usr/local/bin/soccaz-offsite.sh >/dev/null <<'EOF'
#!/bin/sh
# Kopiert neue Sicherungen auf die Hetzner Storage Box (zweites Ziel). Loescht dort NIE und ueberschreibt NIE. Nur Zielname und Schluesseldatei stehen hier, keine Passwoerter.
set -eu
SRC="/home/deploy/soccaz/backups/"
HOST="uXXXXXX@uXXXXXX.your-storagebox.de"
DEST="$HOST:soccaz-backups/"
KEY="/home/deploy/.ssh/storagebox_ed25519"
# nur kopieren, wenn die neueste lokale Sicherung frisch und vollstaendig ist (sonst steht die Sicherung: laut abbrechen)
NEUESTE="$(ls -1t "$SRC"socaz-*.sql.gz 2>/dev/null | head -1)"
[ -n "$NEUESTE" ] || { echo "[offsite] keine lokalen Sicherungen: abgebrochen"; exit 1; }
[ -n "$(find "$NEUESTE" -mmin -1560)" ] || { echo "[offsite] neueste Sicherung ist aelter als 26 Stunden: abgebrochen"; exit 1; }
gzip -t "$NEUESTE" || { echo "[offsite] neueste Sicherung ist beschaedigt: abgebrochen"; exit 1; }
gunzip -c "$NEUESTE" | tail -n 20 | grep -q '^-- PostgreSQL database dump complete' || { echo "[offsite] neueste Sicherung ist unvollstaendig: abgebrochen"; exit 1; }
# --ignore-existing: was auf der Box liegt, bleibt unveraendert. Punktdateien und *.part sind unfertige Reste: nie kopieren.
# Ohne --partial und --inplace: eine abgebrochene Uebertragung legt keine halbe Datei unter dem richtigen Namen ab.
rsync -a --ignore-existing --exclude='.socaz-*' --exclude='*.part' -e "ssh -p 23 -i $KEY -o StrictHostKeyChecking=yes" "$SRC" "$DEST"
echo "[offsite] ok $(date -u +%Y-%m-%dT%H:%M:%SZ)"
EOF
sudo chmod 755 /usr/local/bin/soccaz-offsite.sh
(crontab -l 2>/dev/null | grep -v soccaz-offsite.sh; echo '45 3 * * * /usr/local/bin/soccaz-offsite.sh >> /home/deploy/offsite.log 2>&1') | crontab -   # idempotent: ein zweiter Aufruf legt keinen doppelten Eintrag an
/usr/local/bin/soccaz-offsite.sh
grep -c -e '--delete' /usr/local/bin/soccaz-offsite.sh
```
   Erwartet: `[offsite] ok <Zeit>`, zuletzt **`0`** (eine Zahl über 0 = noch die alte, löschende Fassung: **STOPP**). In der Box liegen `soccaz-backups/socaz-…sql.gz` und `….manifest.json`. Der Auftrag läuft täglich um 03:45 UTC, **nach** dem Dump um 03:30. Die Box hält zusätzlich **Snapshots** (laut Hetzner-Seite bis zu 10 manuelle und 10 automatische Plätze bei BX11): einen **täglichen automatischen Snapshot** in der Console einschalten, damit eine von Hand gelöschte Sicherung wiederkommt. Nach dem Einrichten **am nächsten Tag** prüfen: `tail -3 ~/offsite.log`.

**Nie ergänzen:** `--delete` (löscht gute Kopien), `--partial`, `-P` oder `--inplace` (eine halbe Datei bliebe unter dem richtigen Namen, und `--ignore-existing` behielte sie dauerhaft). **Staging und Produktion nie in denselben Ordner** (Warnung oben): beide sichern um 03:30; bei gleichem Dateinamen wird der zweite **still übersprungen**.

**Beleg (lokal, Wegwerf-Container mit `sshd` und echtem `rsync` auf beiden Seiten, nicht gegen die Box):** leere Quelle, gelöschte und geänderte lokale Datei ändern das Ziel nicht; nach getrennter Leitung, beendetem oder hart beendetem Sender bzw. Empfänger und bei voller Platte gab es **keine** Datei unter dem Zielnamen, der nächste Lauf holte sie vollständig nach. Nach hartem Beenden des Empfängers bleibt eine versteckte Zwischendatei (`.socaz-…`) auf der Box liegen. Sie kann **Teile der Datenbank** enthalten; sichtbar nur mit `ls -la`, beim Aufräumen mit löschen.

**Neuaufbau: Sicherung von der Box holen** **UNGETESTET (auf keinem Server ausgeführt).** **Nur für Produktion:** `soccaz-backups` ist der Produktionsordner, seine Daten gehören nie auf Staging. **Voraussetzung: Schritt 1 bis 4 sind erledigt; den Offsite-Auftrag noch nicht einrichten** (Warnung oben). **Ein Sicherungslauf (auch `once`) löscht in `~/soccaz/backups` Dateien, die älter als 14 Tage sind:** Kopien, die bleiben sollen (auch zurückgeholte von der Box), **außerhalb** von `backups` aufbewahren, z. B. in `~/box-kopien`. Reihenfolge, auf dem **neuen** Server als `deploy` (`uXXXXXX` ersetzen):
1. Neuer Schlüssel, auf der Box hinterlegen (fragt das Box-Passwort; Befehl laut Hetzner-Doku „Storage Box: SSH-Schlüssel“, dort prüfen), Fingerabdruck bestätigen. **Gibt es den Schlüssel schon** (`ls ~/.ssh/storagebox_ed25519`, z. B. auf einem wiederhergestellten Server): die ersten beiden Befehle **auslassen**, den vorhandenen Schlüssel nicht überschreiben.
```
ssh-keygen -t ed25519 -f ~/.ssh/storagebox_ed25519 -N ""
cat ~/.ssh/storagebox_ed25519.pub | ssh -p 23 uXXXXXX@uXXXXXX.your-storagebox.de install-ssh-key
ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXXX@uXXXXXX.your-storagebox.de ls -l soccaz-backups
```
2. Die gewünschte Datei wählen (**auf die Größe achten:** eine auffallend kleine Datei kann die leere Sicherung eines neuen Servers sein), holen und prüfen (`<zeit>` ersetzen):
```
command -v rsync || sudo apt-get install -y rsync
mkdir -p ~/box-kopien && chmod 700 ~/box-kopien
rsync -a -e "ssh -p 23 -i ~/.ssh/storagebox_ed25519" uXXXXXX@uXXXXXX.your-storagebox.de:soccaz-backups/socaz-<zeit>.sql.gz ~/box-kopien/
gunzip -c ~/box-kopien/socaz-<zeit>.sql.gz | tail -n 20 | grep -c '^-- PostgreSQL database dump complete'
echo ~/box-kopien/socaz-<zeit>.sql.gz > ~/letzte-gute-sicherung
```
Erwartet: die Prüfung meldet `1`.
3. Einspielen nach [`notaus-wiederherstellen.md`](notaus-wiederherstellen.md). **Danach** neu sichern (`cd ~/soccaz && docker compose exec -T backup sh /backup-loop.sh once </dev/null`) und **erst dann** Offsite-Skript und Auftrag einrichten (Block oben). Erwartet: eine Zeile `[backup] …socaz-…sql.gz (<Zahl> Bytes)`; bei `FEHLGESCHLAGEN` **STOPP**, Offsite nicht einrichten (sonst wäre die leere Sicherung die neueste und der Lauf meldete trotzdem `ok`).

**Aufräumen auf der Box (bewusst von Hand, nach dem 12.12.)** **UNGETESTET.** Die Box wächst, weil nichts automatisch gelöscht wird; wie lange die Fremdkopien aufbewahrt werden, ist **OFFEN** (Nutzer/Anwalt, `docs/recht/datenliste.md` 11). Ansehen, dann **jede Datei einzeln mit vollem Namen** löschen (keine Platzhalter; vorher prüfen, dass eine neuere gute Sicherung auf der Box liegt):
```
ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXXX@uXXXXXX.your-storagebox.de ls -la soccaz-backups
ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXXX@uXXXXXX.your-storagebox.de rm soccaz-backups/socaz-<zeit>.sql.gz soccaz-backups/socaz-<zeit>.manifest.json
```
**Liegt die Datei noch auf dem Server** (bis etwa 14 Tage), lädt der nächste Lauf sie wieder hoch: beim bewussten Löschen von Personendaten auch dort prüfen. Kopien in `~/box-kopien`, `~/restore-quelle.sql.gz` und auf Ihrem Rechner (`~/soccaz-restore`) enthalten die **ganze Datenbank**: nach Gebrauch von Hand löschen. Gelöschte Dateien bleiben in vorhandenen Box-Snapshots, bis diese ersetzt oder gelöscht sind. Automatische Aufbewahrung: Backlog 279.

Ein Manifest ohne gleichnamige `.sql.gz` ist ein Rest eines abgebrochenen Laufs (keine Personendaten); lokal verschwindet es beim nächsten Lauf, auf der Box bleibt es liegen.

**Einmalig: alle vorhandenen Sicherungen auf dem Server prüfen** **UNGETESTET (auf keinem Server ausgeführt).**
Ältere Läufe konnten einen gescheiterten Dump als Sicherung ablegen.
```
cd ~/soccaz && for f in backups/socaz-*.sql.gz; do if gzip -t "$f" 2>/dev/null && gunzip -c "$f" | tail -n 20 | grep -q '^-- PostgreSQL database dump complete'; then echo "ok     $f"; else echo "DEFEKT $f"; fi; done
```
Erwartet: jede Zeile `ok`. `DEFEKT`: diese Datei taugt nicht zum Zurückspielen; melden und prüfen, ob eine gute, ausreichend neue Sicherung da ist (sonst sofort neu sichern, 13.2).

**Nach jedem `git pull`, der `scripts/backup-loop.sh` ändert** **UNGETESTET (auf keinem Server ausgeführt).** **Vorher:** das Neuerzeugen verwirft das bisherige Container-Log, also zuerst nachsehen (`docker compose logs --tail 50 backup`). Staging: `sh scripts/staging-compose.sh`.
```
cd ~/soccaz && docker compose up -d --force-recreate backup
docker compose logs --tail 3 backup
```
Ohne das läuft im Container weiter **das alte Skript**. Erwartet: eine Zeile `[backup] läuft täglich um 03:30 UTC …`. Die Zeile gibt auch das alte Skript aus; Beleg für das neue (Backup-Fix): `docker compose exec -T backup grep -c MIN_DUMP_BYTES /backup-loop.sh` zeigt eine Zahl **über 0** (altes Skript: `0`).

**Niemand wird benachrichtigt.** **UNGETESTET (auf keinem Server ausgeführt).** Ein Fehlschlag der **zeitgesteuerten** Läufe steht nur im Container-Log (Sicherung) bzw. in `~/offsite.log` (Kopie auf die Box). Bei **Handläufen** (`backup-loop.sh once`, `soccaz-offsite.sh` von Hand, z. B. 13.2) steht er **nur im Terminal**: dort die Ausgabe lesen. Regelmäßig nachsehen, vor dem Turnier täglich:
```
docker compose logs --since 48h backup | grep -i -E "fehlgeschlagen|error"; tail -3 ~/offsite.log
```
Erwartet: keine Fehlerzeile und `[offsite] ok` von heute.

**Zugriffsrechte der Sicherungen** **UNGETESTET (auf keinem Server ausgeführt).** Die Sicherungen sind **unverschlüsselt** (reines gzip). Sie und die Manifeste in `backups` haben die Rechte `0644`, also **lesbar für jedes Konto, das den Pfad betreten darf** (die Dateien legt der Container als `root` an, der Spiegel-Auftrag liest sie als `deploy`). Das Skript schränkt das Verzeichnis **nicht** ein: wer hineinkommt, hängt allein an den Rechten des Wegs dorthin. `root` und Mitglieder der Gruppe `docker` kommen immer heran.
```
namei -l /home/deploy/soccaz/backups
```
Erwartet: bei `/home/deploy` haben **andere keine Rechte** (`drwxr-x---`). Steht dort für andere `r` oder `x`: `chmod 750 /home/deploy`, erneut prüfen. Eine Änderung der Dateirechte folgt erst nach dem 12.12. (Backlog 275).

### 12.4 Wiederherstellungsprobe (Skript)
Auf **Ihrem Rechner mit Postgres** (nicht auf dem Server; die Probe rührt keine echte Datenbank an). **Eigener Schlüssel für den Rechner** (der Server-Schlüssel `storagebox_ed25519` verlässt den Server nie): einmalig `ssh-keygen -t ed25519 -f ~/.ssh/storagebox_rechner_ed25519` (mit Passphrase) und den öffentlichen Teil **zusätzlich** bei der Storage Box hinterlegen (wie in 12.3); später lässt er sich einzeln wieder entfernen.
```
mkdir -p ~/soccaz-restore
rsync -a --exclude='.socaz-*' -e "ssh -p 23 -i ~/.ssh/storagebox_rechner_ed25519" uXXXXXX@uXXXXXX.your-storagebox.de:soccaz-backups/ ~/soccaz-restore/
ls -1 ~/soccaz-restore | tail -4
RESTORE_ADMIN_URL=postgres://<konto>@127.0.0.1:5432/postgres node scripts/restore-test.mjs ~/soccaz-restore/socaz-<zeit>.sql.gz
```
Erwartet: die neueste Datei ist **jünger als 26 Stunden**; das Skript meldet die Prüfungen (Einspielen, Tabellen gegen das Manifest, Summe der Buchungen, Beweiskette) mit `PASS` (Einzelheiten und Optionen: `BETRIEB.md`, „Restore-Probe“). **Vor dem Go-live einmal, danach monatlich.** Im Ernstfall: neuen Server aus dem **Hetzner-Backup** oder einem Snapshot erstellen (Console, Server, Backups, „Server aus Backup erstellen“) **oder** frischen Server nach Schritt 1 bis 4 aufbauen und die Sicherung einspielen ([`notaus-wiederherstellen.md`](notaus-wiederherstellen.md), „Neuer Server“).

**Beim Neuaufbau oder Zurückspielen eines Server-Backups:** auf einem neuen Server **erst Schritt 1 bis 4**, dann die Sicherung holen (12.3, „Neuaufbau: Sicherung von der Box holen“); den Offsite-Auftrag **nicht einrichten** bzw. auf einem wiederhergestellten Server **sofort entfernen** (er bringt den Auftrag und womöglich die alte, löschende Fassung mit), bis eingespielt und neu gesichert ist.

### 12.5 Updates, Neustart, Protokolle
- **Neustart-Verhalten:** Alle Dienste laufen mit `restart: unless-stopped`, Docker startet beim Hochfahren selbst. **Probe einmal vor dem Go-live** (Generalprobe Di 1.12. abends): `sudo reboot`, nach 2 Minuten `docker compose ps -a` (alle `running`, `app` `(healthy)`, `migrate` beendet), Smoke-Test (Schritt 5). Erwartet: alles grün ohne Eingriff.
- **System-Updates:** Sicherheitsupdates laufen automatisch (`unattended-upgrades`), ein Neustart nie von selbst. **Kernel-Updates** werden mit einem **geplanten Neustart** wirksam: den letzten Neustart **Mo 7.12.** einplanen, danach **bis 13.12. keine Neustarts außer bei Störung**.
- **App-Update:** Abschnitt 9; vorher Server-Snapshot (Console) und die Vorbereitung aus `notaus.md`, Abschnitt 3.
- **Protokolle:** `docker compose logs --tail 200 app`; live `docker compose logs -f --since 10m app`. Die Größe ist begrenzt (Schritt 1f: je 3 Dateien à 10 MB). **Platte prüfen:** `df -h /` (Warnung ab 80 %), `docker system df`. Fehler: diese Protokolle; **Sentry (`SENTRY_DSN`) PAUSE: erst einschalten, wenn der Nutzer entschieden hat (13.3).** Erreichbarkeit: optional Uptime Kuma (`BETRIEB.md`, Überwachung).

### 12.6 Domain-Umzug (Empfehlung: erst nach dem 12.12.)
- **Kein Domain-Umzug** (AuthInfo-Code, Wechsel zu einem anderen Anbieter) **vor dem 12.12.**: ein Umzug kann DNS und E-Mail kurz stören, genau in der heißen Phase. Bis dahin bleibt `socaz.de` bei ALL-INKL, nur die A-Einträge zeigen auf Hetzner.
- **Danach:** erst den Umzug durchführen, dann **E-Mail prüfen** (Postfächer, Weiterleitungen, `MX`/`SPF`/`DKIM` unverändert, Testmail hin und zurück), und **erst dann ALL-INKL kündigen**. Vor der Kündigung alle Postfächer und Weiterleitungen exportieren oder dokumentieren.
- **TTL:** vor dem Go-live auf 300 Sekunden (Schritt 2), nach ruhigem Betrieb zurück.

## 13. Turnierwoche und Turniertag 12.12.
Hetzner, Staging und Server bedient **der Nutzer**; hier steht nur die Vorbereitung.

### 13.1 Freeze ab Do 10.12. bis nach dem Turnier: komplett
- [ ] **Keine Merges, kein `git pull`, kein Build, kein Deploy**, keine Abhängigkeits- oder Dependabot-Updates, keine Migrationen.
- [ ] **Keine Änderung** an `.env`, DNS, Firewall, Google- oder Apple-Konsole; **kein Neustart** von Server oder Containern.
- [ ] **Keine Änderung unter `/admin/einstellungen`** (Zahlungsschalter wirken sofort, ohne Deploy).
- [ ] **Keine Schreibzugriffe von Hand** auf die Datenbank und **keine Skripte** (`set-owner`, Seed, Import, SQL).
- [ ] **Kein `apt upgrade`**; automatische Updates: Abschnitt 13.1a.
- [ ] Alles, was noch geändert werden soll (auch `SENTRY_DSN`), ist **bis Mi 9.12.** erledigt und geprüft.
- **Erlaubt:** Sicherungen ziehen, Protokolle lesen, die nur lesenden Abfragen (10b, 13.4), das Turnier in der Oberfläche führen.
- **Ausnahme nur bei Störung** (Seite nicht nutzbar): **der Nutzer entscheidet**, vorher Sicherung (13.2).

### 13.1a NUTZERENTSCHEID (noch OFFEN): automatische Updates und Neustarts vom 10.12. bis 13.12. pausieren
**UNGETESTET (auf keinem Server ausgeführt).**
Dafür spricht: ein automatisches Update (z. B. von Docker) kann mitten im Turnier die Container neu starten. Dagegen: vier Tage keine automatischen Sicherheitsupdates. **Nur ausführen, wenn der Nutzer das entschieden hat** (ohne Entscheid bleibt alles, wie es ist).

**Vorher, bis Mo 7.12.** (einmal aktualisieren und prüfen; ein dabei nötiger Neustart ist der letzte geplante aus Abschnitt 12.5):
```
sudo apt-get update && sudo apt-get upgrade -y --with-new-pkgs
[ -f /var/run/reboot-required ] && echo NEUSTART-NOETIG || echo OK
cd ~/soccaz && docker compose ps
```
Dazu **auf dem eigenen Rechner** im Projektordner (der Server hat kein Node): `node scripts/smoke.mjs https://socaz.de --turnier-only --zahlungen-aus`, mit `--apple`, wenn Apple eingeschaltet ist.

Erwartet: `OK` (bei `NEUSTART-NOETIG`: jetzt `sudo reboot`, dann erneut prüfen), alle Dienste laufen, Smoke grün.

**Pausieren (Mi 9.12. abends):**
```
sudo systemctl disable --now apt-daily.timer apt-daily-upgrade.timer
systemctl is-active apt-daily.timer apt-daily-upgrade.timer
```
Erwartet: zweimal `inactive`. Damit starten keine automatischen Updates mehr (Wartung durch den Hoster ausgenommen).

**Wieder einschalten (nach dem Turnier, ab Mo 14.12.):**
```
sudo systemctl enable --now apt-daily.timer apt-daily-upgrade.timer
systemctl is-active apt-daily.timer apt-daily-upgrade.timer
```
Erwartet: zweimal `active`.

### 13.2 PFLICHT am 12.12.: Datensicherung VOR dem Anstoß (spätestens 1 Stunde vorher)
**UNGETESTET (auf keinem Server ausgeführt).** Nur die Inhaltsprüfung der Sicherung wurde lokal in einem Wegwerf-Container probiert.
```
cd ~/soccaz && docker compose exec backup sh /backup-loop.sh once
```
**Inhalt der Sicherung prüfen (Pflicht: die Meldung `[backup] …` und eine Größe über 0 beweisen NICHTS):**
```
f="$(ls -1t backups/socaz-*.sql.gz | head -1)"; echo "$f"
find "$f" -mmin -10 | grep -c .
gunzip -c "$f" | tail -n 10 | grep -c "PostgreSQL database dump complete"
```
Erwartet: der Dateiname, dann `1` (von eben) und `1` (Dump vollständig). Sonst **STOPP**: nicht auf die Box kopieren, nicht weitermachen, `docker compose logs --tail 20 backup` ansehen und melden.
**Erst danach** auf die Box kopieren:
```
/usr/local/bin/soccaz-offsite.sh
```
Erwartet: `[offsite] ok <Zeit>`. Zusätzlich in der Hetzner-Konsole einen **Snapshot** anlegen. Schlägt etwas fehl: **vor dem Anstoß** melden. Die Wiederherstellungsprobe (12.4) muss **vorher** schon einmal gelungen sein.

### 13.3 Fehlerüberwachung AN (bis Mi 9.12.)
**Vorgemerkt: Sentry beim Go-live einschalten. Vorher: AV-Vertrag (Auftragsverarbeitung) mit Sentry und Nennung von Sentry im Datenschutztext.** Die PAUSE unten bleibt, bis beides vorliegt und der Nutzer entschieden hat.
**UNGETESTET (auf keinem Server ausgeführt).**
**PAUSE: erst einschalten, wenn der Nutzer über Sentry entschieden hat** (Dienstleister, Vertrag zur Auftragsverarbeitung, Datenschutztext; `docs/recht/dienstleister.md`). Seit #437 filtert die App Fehler, **bevor** sie ins Containerprotokoll und an Sentry gehen (`src/lib/log-filter.ts`: von einem Fehler bleiben Klasse, Code, Constraint, Stack-Stellen, Route und digest, nicht die Meldung mit den Datenbankwerten; sonstiger freier Text wird nur nach bekannten Mustern geschwärzt, das ist keine Garantie). Das gilt erst, wenn der Server mit diesem Stand **neu gebaut** ist:
```
cd ~/soccaz && git log --oneline | grep -c "(#437)"
```
Erwartet: `1`. Der Befehl belegt nur den ausgecheckten Stand: danach muss `docker compose up -d --build` gelaufen sein. `0` = alter Stand: Fehlermeldungen gehen ungefiltert samt Werten hinaus, **nicht einschalten**.
1. Sentry-Konto und Projekt je Umgebung anlegen (Nutzer; Region und Vertrag zur Auftragsverarbeitung sind Nutzer-/Anwaltsfragen).
2. `SENTRY_DSN` in die `.env`. **Danach NICHT einfach `docker compose up -d` tippen:** auf Staging startet das die Seite ohne Zugangsschutz, noindex und Banner. Dieser Befehl wählt selbst richtig (Staging erkennt er an einem **ausgefüllten** `STAGING_BASIC_AUTH_USER` in der `.env`, ohne Werte zu zeigen; auf socaz.de dürfen die `STAGING_…`-Namen nicht ausgefüllt sein):
```
cd ~/soccaz && if grep -q '^STAGING_BASIC_AUTH_USER=.' .env; then sh scripts/staging-compose.sh up -d; else docker compose up -d; fi
```
Prüfen ohne den Wert zu zeigen (auf Staging auch hier und in Schritt 3 `sh scripts/staging-compose.sh` statt `docker compose`):
```
docker compose exec -T app sh -c 'test -n "$SENTRY_DSN" && echo OK || echo FEHLT'
```
3. Zustellung prüfen (eine Probemeldung ohne Personendaten, vom Server aus):
```
docker compose run --rm -e SENTRY_DSN="$(grep '^SENTRY_DSN=' .env | cut -d= -f2- | tr -d "\"'")" migrate node -e 'const S=require("@sentry/node");S.init({dsn:process.env.SENTRY_DSN});S.captureMessage("Soccaz Probe");S.flush(5000)'
```
Erwartet: „Soccaz Probe“ erscheint **in der Sentry-Oberfläche**. Nur das zählt: der Befehl selbst meldet auch dann keinen Fehler, wenn nichts ankommt.
- Gemeldet werden **nur Serverfehler**, keine Fehler im Browser. Zusätzlich Alarm bei Ausfall: Uptime Kuma (optional, `BETRIEB.md`).
- Ohne Sentry: am Turniertag `docker compose logs -f --since 10m app` mitlaufen lassen.

### 13.4 Trichter 12.12.: Wo bleiben Spieler hängen? (nur lesend, nur Zahlen)
**UNGETESTET auf dem Server** (nur lokal gegen eine Testdatenbank ausgeführt).
**Zeitpunkt:** vor dem Anmeldeschluss zum Erinnern, und **unmittelbar bevor der Veranstalter „Anmeldung schließen“ drückt** (das geht jederzeit). **Grenze:** beim Schließen und beim Abmelden werden Team und Kader **gelöscht**; danach zeigen die Spalten nur noch die verbliebenen Teams. Die letzte Abfrage zählt, wie viele Teams so verschwunden sind.

Der Nutzer führt es selbst auf dem Server aus. `<turnier-id>` wie in 10b (UUID ohne `?t=…`). Die Transaktion ist **nur lesend**; es erscheinen keine Namen oder Adressen. Staging: `sh scripts/staging-compose.sh exec -T db` statt `docker compose exec -T db`.
```
docker compose exec -T db psql -U socaz -d socaz -v ON_ERROR_STOP=1 -v tid=<turnier-id> <<'SQL'
begin transaction read only;
with konto as (
  select id, onboarded_at is not null as onboarded from users
  where banned_at is null and email not like '%@geloescht.invalid' and email not like '%@staging.invalid'
), stufen as (
  select k.id, k.onboarded,
    k.onboarded and exists (select 1 from team_members m join teams t on t.id = m.team_id
      where m.user_id = k.id and t.kind = 'team' and t.archived_at is null) as im_team,
    exists (select 1 from team_members m join tournament_teams tt on tt.team_id = m.team_id
      where m.user_id = k.id and tt.tournament_id = :'tid') as im_turnierteam,
    exists (select 1 from tournament_players p where p.user_id = k.id and p.tournament_id = :'tid') as im_kader
  from konto k
)
select count(*) as konten,
  count(*) filter (where onboarded) as onboarded,
  count(*) filter (where im_team) as im_team,
  count(*) filter (where im_turnierteam) as in_angemeldetem_team,
  count(*) filter (where im_kader) as im_kader,
  count(*) filter (where im_turnierteam and not im_kader) as fehlt_im_kader
from stufen;
select count(*) as teams_angemeldet, count(*) filter (where ready_at is not null) as teams_vollzaehlig
from tournament_teams where tournament_id = :'tid';
select action, count(*) from audit_log
where entity = 'tournament' and entity_id = :'tid' and action in ('tournament.drop_unready', 'tournament.withdraw')
group by action;
rollback;
SQL
```
Erwartet: zwei Tabellen mit je einer Zeile, dann eine dritte (leer, wenn kein Team entfernt wurde: `drop_unready` = beim Schließen, `withdraw` = abgemeldet), dann `ROLLBACK`.
| Spalte | Bedeutung |
|---|---|
| `konten` | alle Konten (ohne gelöschte, gesperrte und Staging-Seed), auch Veranstalter und Admins |
| `onboarded` | Ersteinrichtung abgeschlossen |
| `im_team` | eingerichtet und in irgendeinem Team |
| `in_angemeldetem_team` | Mitglied eines Teams, das in **diesem** Turnier angemeldet ist |
| `im_kader` | im Turnier-Kader |
| `fehlt_im_kader` | Mitglied eines angemeldeten Teams, aber **nicht** im Kader: diese Spieler über den Captain erinnern (`captain-anleitung.md`) |
| `teams_angemeldet`, `teams_vollzaehlig` | Teams im Turnier und davon „vollzählig“ |

### 13.5 Kurze Spieler-Umfrage (Entwurf, ohne neues Werkzeug)
Mündlich nach dem Turnier oder auf Zetteln, **freiwillig, ohne Namen**; nichts davon wird in Soccaz gespeichert.
1. Hat die Anmeldung auf Anhieb geklappt? Wenn nein: woran lag es?
2. Wusstest du, dass du nach dem Teambeitritt noch dem Turnier-Kader beitreten musst?
3. Hast du Spielplan und Ergebnisse am Turniertag schnell gefunden?
4. Was hat genervt oder gefehlt?
5. Würdest du Soccaz beim nächsten Turnier wieder nutzen? (ja / eher ja / eher nein / nein)

## 14. Server-Protokolle: Datenbank und Webserver gefiltert, die App NICHT
**UNGETESTET auf einem Server** (die Prüfbefehle wurden nur lokal in Wegwerf-Containern nachgestellt). Gilt erst, wenn der Stand mit den Protokoll-Einstellungen (`docker-compose.yml`, `Caddyfile`, `Caddyfile.staging`) auf dem Server ist. Staging: immer `sh scripts/staging-compose.sh` statt `docker compose`.

**ACHTUNG:** Dieser Abschnitt filtert nur die Protokolle von **`db` und `caddy`**. Die Protokolle der **`app`** können **Einladungs-Token und andere Werte** enthalten, auch im Normalbetrieb (wie viel, hängt vom Stand der App ab). `app`-Protokolle (und alles mit `docker compose logs` ohne Dienstnamen) **immer vertraulich behandeln und nie ungeprüft weitergeben**.

### 14.1 Ausrollen (bis Mi 9.12., nie im Freeze)
Beim ersten Ausrollen werden **alle Container neu erstellt, auch `db`** (kurze Unterbrechung), und **die alten Container-Protokolle gehen verloren**. **Auf Staging** in allen Befehlen `sh scripts/staging-compose.sh` statt `docker compose`. Darum in dieser Reihenfolge:

**0. Rückweg vorbereiten, noch im alten Stand, VOR `git pull`:** die Vorbereitung aus [`notaus.md`](notaus.md), Abschnitt 3 (Stand, Image und geprüfte Sicherung merken). Bei `STOPP` **nicht ausrollen**. Außerdem vorher die Vorprüfung aus Abschnitt 9 (Ergebnis `0`), nachher den Smoke-Test (Schritt 5) und die Prüfung `app` = `(healthy)` (Schritt 4).

**1. Datenbank sichern** (Schritt 7) und den Inhalt prüfen (13.2):
```
docker compose exec backup sh /backup-loop.sh once
```
**2. Alte Protokolle sichern, nur wenn sie noch gebraucht werden** (die Datei enthält Token: vertraulich, nach Gebrauch löschen):
```
( umask 077; docker compose logs --no-color > ~/protokolle-vor-update.txt )
```
**3. Erst dann den neuen Stand holen und ausrollen:**
```
cd ~/soccaz && git switch main && git pull
docker compose up -d --build
docker compose up -d --force-recreate caddy
docker compose up -d --force-recreate backup
```
Ohne die `caddy`-Zeile liest ein laufender Caddy ein geändertes `Caddyfile` nicht (die Datei ist einzeln eingebunden). Das gilt für jede spätere Änderung am `Caddyfile`.

### 14.2 Aufbewahrung
Docker-Protokolle je Dienst **höchstens 3 Dateien à 10 MB** (`docker-compose.yml`); ältere werden überschrieben. Das gilt für neu erstellte Container.

**Was bleibt:** Eine Fehlermeldung der Datenbank kann im Einzelfall einen Wert nennen (z. B. bei falschem Datentyp: `invalid input syntax for type integer: "…"`). Die Protokolle der App selbst deckt dieser Abschnitt nicht ab (siehe ACHTUNG oben; unerwartete Datenbankfehler: 13.3). Protokolle darum nie ungeprüft weitergeben. Die Grenze ist nur eine Größe: bei wenig Verkehr bleiben alte Zeilen lange liegen.

### 14.3 Prüfpunkte (nach dem Ausrollen)
**Begrenzung:**
```
docker inspect -f '{{.Name}} {{.HostConfig.LogConfig.Config}}' $(docker compose ps -q)
```
Erwartet: in jeder Zeile `max-file:3 max-size:10m`.

**Datenbank:**
```
docker compose exec -T db psql -U socaz -d socaz -Atc "show log_error_verbosity" -c "show log_min_error_statement"
```
Erwartet: zwei Zeilen, `terse` und `panic`.

**Webserver** (die **laufende** Konfiguration, nicht nur die Datei):
```
docker compose exec -T caddy wget -qO- http://127.0.0.1:2019/config/ | grep -o '"filter":"delete"' | wc -l
```
Erwartet: `3`. Bei `0`: `docker compose up -d --force-recreate caddy`, erneut prüfen.

**Nichts im Klartext in `db` und `caddy`** (nach etwas Betrieb; sagt **nichts** über die App):
```
docker compose logs db caddy | grep -cE 'DETAIL:|STATEMENT:|einladung/|/spiel/|[?&](t|code)='
```
Erwartet: `0`. Bei mehr: die Zeilen **nicht** weitergeben, melden.

**App, nur zur Information:**
```
docker compose logs app | grep -cE 'einladung/[A-Za-z0-9_-]{16,}|/spiel/[A-Za-z0-9_-]{16,}|[?&](t|code)=[A-Za-z0-9_-]{16,}'
```
Eine Zahl über `0`: die App-Protokolle enthalten Token. `0` beweist nicht, dass sie frei davon sind (Werte stehen auch in anderer Form darin).
