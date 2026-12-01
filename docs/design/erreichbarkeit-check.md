# Erreichbarkeits-Check: Vergleich (Anlage zu `notaus.md`, Abschnitt 4)

Kostenlose Stufen, Anbieterseiten abgerufen am 2026-12-01; Bedingungen können sich ändern.

| Dienst | Gewerblich erlaubt? | Intervall, Umfang | Meldung | Haken |
|---|---|---|---|---|
| [UptimeRobot](https://uptimerobot.com/pricing/) | **Ja** ([Terms](https://uptimerobot.com/terms/) Nr. 3: „any use, including commercial and business use“) | 5 Min., 50 Monitore | Handy-App vorhanden; **dass Push in der Gratisstufe geht, steht nicht ausdrücklich da** | höchstens 5 Integrationen. Sitz Slowakei; Verarbeitung laut [DPA, Version 2.2](https://uptimerobot.com/dpa/) in EU, USA und weiteren Standorten der Unterauftragnehmer |
| [HetrixTools](https://hetrixtools.com/pricing/uptime-monitor/) | [Terms](https://hetrixtools.com/terms-of-service/): weder ausdrücklich erlaubt noch verboten | 1 Min., 15 Monitore | Telegram, Pushover, ntfy.sh in jeder Stufe | alle 90 Tage einloggen; inaktive Gratiskonten und ihre Monitore dürfen abgeschaltet werden; HetrixTools, Inc. |
| [Better Stack](https://betterstack.com/pricing) | Gratisstufe laut Preisseite „for personal projects“ | 10 Monitore; Intervall nicht angegeben | Slack und E-Mail | nicht empfohlen |

**Empfehlung: UptimeRobot** (gewerbliche Nutzung ausdrücklich erlaubt, AV-Vertrag Teil der Bedingungen). Kommt beim Testalarm keine Meldung aufs Handy: E-Mail-Meldung mit Handy-Benachrichtigung, oder HetrixTools mit Telegram, nachdem Sie dessen Bedingungen selbst gelesen haben.

## Einrichten (Nutzer)
Endpunkt `https://socaz.de/api/health` gibt es schon, mit Datenbankprüfung (`200 {"status":"ok"}`, bei Datenbankausfall `503`, ohne Daten): nichts zu bauen. HTTP-Monitor darauf anlegen, App aufs Handy. **Testalarm:** zweiter Monitor auf `https://socaz.de/gibt-es-nicht` (404); kommt **keine** Meldung aufs Handy, ist der Check nicht fertig. Danach löschen.

Der Prüfer muss **außerhalb** des Servers laufen: Uptime Kuma auf demselben Server meldet dessen Ausfall nicht. Eintrag als Dienstleister: `docs/recht/dienstleister.md`.
