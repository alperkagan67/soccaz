# SoccaV2 – Architektur in Diagrammen

Legende der Phasen in allen Diagrammen:
**P1** Fundament (Auth, Teams, Spielsuche, Lobby, Ergebnis) · **P2** Geld und Halle · **P3** Profile und Community · **P4** Ligen, Turniere, Events · **P5** Reichweite (Streaming, International)

> **Lesehinweis (Stand 2026-12-03):** Die Diagramme der Abschnitte 1 bis 10 sind das Zielbild der Konzeption (Phasen P1 bis P5) und nicht überall der Ist-Stand. Der gebaute Stand für Team-Pflicht, Profil für Gäste, Look-Schalter mit Admin-Oberfläche, Spiel-suchen-Assistent, Betriebsart „nur Turniere“ und die Server-Entwürfe steht in **Abschnitt 11**; Stellen, an denen die Diagramme dem Code widersprechen, stehen in **Abschnitt 12** (Liste, nicht in die Diagramme eingearbeitet). Bei Widerspruch gilt der Code.

---

## 1. Gesamtübersicht (Akteure, Oberflächen, Dienste, Daten, Externe)

```mermaid
flowchart TB
  classDef p1 fill:#1f7a3a,stroke:#0d3d1c,color:#fff
  classDef p2 fill:#b8860b,stroke:#5c4305,color:#fff
  classDef p3 fill:#1d5fa8,stroke:#0c2f55,color:#fff
  classDef p4 fill:#7a3fa8,stroke:#3b1d55,color:#fff
  classDef p5 fill:#a83f3f,stroke:#551d1d,color:#fff
  classDef ext fill:#444,stroke:#111,color:#fff
  classDef db fill:#222,stroke:#000,color:#9fe

  subgraph AKT["1. Akteure"]
    direction LR
    Z["Zuschauer"]
    S["Spieler"]
    FS["Freier Spieler"]
    TA["Team-Admin (Captain)"]
    PRO["Profi-Kennzeichen"]
    PA2["Admin 2"]
    PA1["Admin 1 (Betreiber)"]
    HAL["Hallenbetreiber (Zugang je Halle)"]
    SPO["Sponsor"]
    VER["Turnier-Veranstalter"]
  end

  subgraph FE["2. Frontend: Next.js PWA"]
    direction LR
    PUB["Öffentlich: Offene Spiele, Teamseiten, Livescore, Ranglisten (Betriebsart nur Turniere sperrt Teile)"]:::p1
    TEAMUI["Teams, Einladungen, Aufstellung"]:::p1
    LOBBYUI["Spiel suchen (Assistent hinter Schalter), Lobby, Ergebnis"]:::p1
    ADMUI["Admin-Dashboard (Look hinter Schalter)"]:::p1
    WALLETUI["Karte, Zahlungen, Belege (Zahlungen am Start AUS)"]:::p2
    HALLEUI["Halle: Anfragen, Kalender, Mitarbeiter"]:::p2
    PROFILEUI["Profile, Abzeichen, Kommentare, Spielbericht-Karte"]:::p3
    LEAGUEUI["Ligen, Turniere, Profi-Tag, Overlay"]:::p4
    STREAMUI["Stream-Einbettung"]:::p5
  end

  subgraph BE["3. Backend-Services"]
    direction TB
    subgraph B1["Phase 1: Kern"]
      direction LR
      AUTHSVC["Auth (Google, optional Apple), Rollen Admin 1/Admin 2, Sperren"]:::p1
      SCHALTER["Schalter und Betriebsart (settings, TURNIER_ONLY)"]:::p1
      TEAMPFL["Team-Pflicht, Einspringer"]:::p1
      TEAMSVC["Team, Einladungs-Token"]:::p1
      REQSVC["Spielsuche, Annehmen"]:::p1
      LOBSVC["Lobby, Bereit, Mindestanzahl"]:::p1
      RESSVC["Ergebnis, Streitfall"]:::p1
      EVT["Ereignisse: Tore, Karten"]:::p1
      RT["Echtzeit SSE"]:::p1
      NOTIF["Benachrichtigungen"]:::p1
      AUD["Audit-Protokoll"]:::p1
    end
    subgraph B2["Phase 2: Geld und Halle"]
      direction LR
      LEDGER["Ledger (Konten inkl. Altbestand wallet)"]:::p2
      PAY["Zahlungen, Webhooks (Stripe)"]:::p2
      PRICE["Preise und Anteil"]:::p2
      REFUND["Erstattung, Auto-Absage"]:::p2
      PROMO["Rabattcodes (Altmodell: Tabellen im Schema, keine Oberfläche)"]:::p2
      BOOK["Buchungsaufträge"]:::p2
      INV["Belege PDF"]:::p2
      FINREP["Finanz-Reporting, Alarme"]:::p2
    end
    subgraph B3["Phase 3: Profile"]
      direction LR
      ELO["Elo"]:::p3
      STAT["Statistik, Zuverlässigkeit"]:::p3
      BADGE["Abzeichen"]:::p3
      CARD["Spielbericht-Karte"]:::p3
      MODSVC["Moderation"]:::p3
      MEDIA["Medien"]:::p3
    end
    subgraph B4["Phase 4 und 5"]
      direction LR
      LEAGUE["Ligen, Saisons"]:::p4
      TOUR["Turniere"]:::p4
      CHAL["Stadt-Challenge (Server-Code, keine eigene Seite)"]:::p4
      PROEVT["Profi-Tag"]:::p4
      SPONSOR["Sponsoren"]:::p4
      OVERLAY["OBS-Overlay"]:::p5
      I18N["Sprachen, Zeitzonen"]:::p5
    end
  end

  subgraph DATA["4. Daten"]
    direction LR
    PG[("PostgreSQL")]:::db
    FILES[("Medien: Tabelle media (Bilddaten in der Datenbank)")]:::db
    CACHE[("Echtzeit für SSE (src/server/realtime.ts)")]:::db
  end

  subgraph EXT["5. Externe Dienste"]
    direction LR
    GOOGLE["Google OAuth, Apple (optional)"]:::ext
    STRIPE["Stripe (Karte)"]:::ext
    MAIL["E-Mail, Web-Push"]:::ext
    HALLS["Partnerhallen, Agent"]:::ext
    TWITCH["Twitch, Kick, YouTube, OBS"]:::ext
    TAX["Steuerberater CSV"]:::ext
    JERSEY["Trikot-Partner"]:::ext
    SENTRY["Sentry"]:::ext
  end

  AKT --> FE
  FE --> BE
  BE --> DATA
  BE -.-> EXT

```

---

## 2. Seitenstruktur (alle Routen nach Rolle, Ist-Stand 2026-12-03)

Aus `src/app/**/page.tsx`. In der Betriebsart „nur Turniere“ (`TURNIER_ONLY=1`) sind `/suche`, `/matchmaking`, `/hallen`, `/halle` (außer mit Hallenzugang), `/rangliste`, `/mitspieler`, `/ligen`, `/overlay`, `/profitag`, `/lobby`, `/spiel`, `/app/privatspiel` und `/app/suche` gesperrt (Abschnitt 11.1).

```mermaid
flowchart TD
  classDef pub fill:#1f7a3a,color:#fff
  classDef usr fill:#1d5fa8,color:#fff
  classDef hal fill:#b8860b,color:#fff
  classDef adm fill:#a83f3f,color:#fff

  ROOT["/ Startseite: Spielarten, offene Spiele, Teams, Turniere"]:::pub

  ROOT --> SUCHEN["/suche Offene Spiele filtern"]:::pub
  SUCHEN --> SUCHEN_ID["/suche/id Details, Annehmen"]:::pub
  ROOT --> MM["/matchmaking Spiel anbieten (bei Schalter AN: Weiterleitung auf /app/suche/neu)"]:::pub
  ROOT --> MIT["/mitspieler Mitspieler finden"]:::pub
  ROOT --> TEAMS["/teams Teamverzeichnis"]:::pub
  TEAMS --> TEAM["/teams/slug Teamseite, Verwaltung für den Captain"]:::pub
  ROOT --> SPIELER["/spieler Spielerverzeichnis (gast-sichtbare Profile)"]:::pub
  SPIELER --> SPIELER_ID["/spieler/id Profil: Mitglieder sehen mehr als Gäste; private Profile nur der Name"]:::pub
  ROOT --> SPIELE["/spiele Livescore und Ergebnisse"]:::pub
  SPIELE --> SPIEL["/spiele/id Spielseite: Stand, Ereignisse, Ergebnis melden, Stream"]:::pub
  ROOT --> RANG["/rangliste Elo je Stadt"]:::pub
  ROOT --> LIGEN["/ligen und /ligen/id Tabelle"]:::pub
  ROOT --> PT["/profitag und /profitag/id"]:::pub
  ROOT --> TURNIERE["/turniere Turniere (K.-o.), am Start kostenlos"]:::pub
  TURNIERE --> TURNIER["/turniere/id Anmeldung, Spielplan; /druck für den Ausdruck"]:::pub
  ROOT --> OVL["/overlay/id Stream-Overlay"]:::pub
  ROOT --> HALLEN["/hallen und /hallen/id öffentliche Hallenliste"]:::pub
  ROOT --> LOBBY_PUB["/lobby/offen/id offener Platz einer Lobby"]:::pub
  ROOT --> SPIELTOKEN["/spiel/token Einladung zum Privatspiel"]:::pub
  ROOT --> EINL["/einladung/token Beitritt über Link mit Vorschau"]:::pub
  ROOT --> HILFE["/hilfe (Deutsch und Englisch), /kontakt, /offline, /unter-16"]:::pub
  ROOT --> RECHT["/impressum /datenschutz /agb /hausordnung"]:::pub

  ROOT --> LOGIN["/anmelden Google, Apple (wenn eingeschaltet)"]:::pub
  LOGIN --> ONB["/willkommen vier Schritte: Du, Alter (ab 16), Dein Start, Los geht's"]:::usr

  ONB --> HOME["/app Meine Spiele"]:::usr
  HOME --> EINST["/app/einstellungen: Profil, Benachrichtigungen, Zahlung, Meine Daten, Konto löschen"]:::usr
  HOME --> NOTI["/app/benachrichtigungen"]:::usr
  HOME --> TEAM_NEU["/app/teams/neu Team gründen"]:::usr
  HOME --> SUCHE_NEU["/app/suche/neu Spiel ausschreiben (Assistent bei Schalter AN)"]:::usr
  HOME --> PRIV_NEU["/app/privatspiel/neu Privatspiel zwischen Teams"]:::usr
  HOME --> TURN_NEU["/app/turniere/neu Turnier anlegen (Veranstalter), /fertig/id"]:::usr
  HOME --> LOBBY["/lobby/id Lobby: Uhrzeit, Halle, Bereit; /uebersicht nach der Bestätigung"]:::usr

  ROOT --> HAL["/halle Meine Halle"]:::hal
  HAL --> HAL_AN["/halle/anfragen Halle anmelden (Onboarding)"]:::hal
  HAL --> HAL_KAL["/halle/kalender Öffnungs- und Sperrzeiten"]:::hal
  HAL --> HAL_MIT["/halle/mitarbeiter Zugänge je Mitarbeiter"]:::hal

  ROOT --> ADM["/admin Übersicht"]:::adm
  ADM --> A_SP["/admin/spiele, /nutzer, /teams, /ligen, /profitag, /sponsoren"]:::adm
  ADM --> A_MOD["/admin/moderation, /admin/protokoll"]:::adm
  ADM --> A_BUCH["/admin/buchungen, /admin/hallen, /admin/hallen/anfragen"]:::adm
  ADM --> A_ZS["/admin/zahlungsstreit, /zahlungsstreit/id"]:::adm
  ADM --> A_FIN["/admin/finanzen (Admin 1): /ausgaben, /rechnungen, /spiel/id, /turnier/id"]:::adm
  ADM --> A_BEW["/admin/beweis (Admin 1)"]:::adm
  ADM --> A_EIN["/admin/einstellungen (Admin 1): Schalter, Look, Notabschaltung"]:::adm
  ADM --> A_VOR["/app/look-vorschau Bausteine-Vorschau (Admin)"]:::adm
```

Nicht vorhanden (frühere Diagramme): `/app/guthaben`, `/app/profil`, `/app/spiele`, `/app/lobby/id`, `/app/ich-suche-spiel`, `/challenge`, `/events`, `/admin/codes`, `/admin/aufgaben`, `/admin/rollen`, `/admin/turniere`, `/spiele/id/bericht` (die Karte kommt über `/api/karte/[id]`). Entwicklung: `/dev/komponenten`.

---

## 3. Lebenszyklus: Spielsuche und Spiel (Zustände)

Zustände nach `requestStatus` (`open`, `matched`, `cancelled`, `expired`) und `matchStatus` (`lobby`, `confirmed`, `played`, `disputed`, `cancelled`) in `src/db/schema.ts`; Fristen aus `src/lib/deadlines.ts`, `src/lib/lobby-rules.ts`, `src/lib/result-rules.ts`. Vereinfacht; Einzelheiten stehen in `src/server/lobby.ts`, `requests.ts`, `results.ts`. Zahlungsschritte gelten nur bei eingeschalteten Zahlungen (am Start AUS: Schritte „Uhrzeit“, „Halle“, „Bereit“ ohne Geld).

```mermaid
stateDiagram-v2
  [*] --> SUCHE_OFFEN: Captain schreibt ein Spiel aus (Assistent oder Formular), Privatspiel - Link an den Gegner-Captain
  SUCHE_OFFEN --> SUCHE_ABGELAUFEN: Termin verstrichen ohne Gegner (expired)
  SUCHE_OFFEN --> SUCHE_ABGEBROCHEN: Captain zieht zurück (cancelled)
  SUCHE_OFFEN --> SUCHE_GEMATCHT: anderes Team nimmt an (matched)

  SUCHE_GEMATCHT --> LOBBY: Spiel (match) und Lobby entstehen
  state LOBBY {
    [*] --> UHRZEIT: Termin steht oder Captains einigen sich auf einen Vorschlag
    UHRZEIT --> HALLENWAHL: Veto, Halle streichen (reihum, höchstens 7 Hallen)
    HALLENWAHL --> BEREIT_MACHEN: Spieler treten bei, Einspringer werden dauerhaft Mitglied
    BEREIT_MACHEN --> BEREIT_MACHEN: je Team mindestens 4 bereit (Spiel ist angesetzt)
    BEREIT_MACHEN --> PREIS_FEST: beide Captains bestätigen (nur mit Zahlungen)
  }

  LOBBY --> BESTAETIGT: Frist 48 Stunden vor Anstoß - genug bereit, Halle zugesagt (confirmed)
  LOBBY --> ABGESAGT: zu wenige bereit zur Frist, Captain oder Admin sagt ab (cancelled)
  ABGESAGT --> ERSTATTUNG: nur mit Zahlungen und nach einer Abbuchung - voller Betrag auf die Karte, Absage dann nur durch Admin 1
  ERSTATTUNG --> [*]

  BESTAETIGT --> BUCHUNG: Buchungsauftrag (open, in_progress, booked, unavailable, confirmed, done)
  BESTAETIGT --> ANSTOSS: Zeit erreicht

  ANSTOSS --> GESPIELT: Spiel läuft, Ereignisse (Tore, Karten) werden erfasst
  GESPIELT --> ERGEBNIS_GEMELDET: Captain meldet das Endergebnis (Turnier - auch Abpfiff durch den Veranstalter)
  ERGEBNIS_GEMELDET --> PLAYED: anderes Team bestätigt, oder 48 Stunden ohne Widerspruch (automatisch)
  ERGEBNIS_GEMELDET --> DISPUTED: anderes Team widerspricht
  DISPUTED --> PLAYED: Plattform-Admin entscheidet (Veranstalter im Turnier) und protokolliert
  PLAYED --> AUSWERTUNG: Elo, Statistik, Abzeichen, Spielbericht-Karte, Spieler des Spiels (24 Stunden)
  AUSWERTUNG --> [*]
```

**Offen (kein Zustand):** Ein Spiel in der Lobby oder bestätigt, dessen Termin lange vorbei ist und zu dem kein Ergebnis gemeldet wurde, bleibt offen (Admin-Aufgabe „Ohne Ergebnis“, Backlog 430, 432).

---

## 4. Ablauf aus Nutzersicht (Sequenz: von der Anmeldung bis zum Ergebnis)

Stand 2026-12-03, vereinfacht: Tabellen und Aktionen nach `src/db/schema.ts` und `src/server/*.ts`; Zahlungen sind am Start AUS (die Schritte „Bezahlen“ entfallen), Spiel suchen als Assistent nur bei eingeschaltetem Schalter (Abschnitt 11.5).

```mermaid
sequenceDiagram
  autonumber
  actor A as Team-Admin A
  actor B as Team-Admin B
  actor P as Spieler
  actor F as Einspringer
  participant UI as Frontend PWA
  participant SV as Backend
  participant DB as PostgreSQL
  participant RT as Echtzeit SSE
  participant PUSH as Push und Mail
  participant PA as Platform-Admin

  A->>UI: Anmelden mit Google (oder Apple, wenn eingeschaltet)
  UI->>SV: Auth Callback
  SV->>DB: Nutzer anlegen oder laden
  A->>UI: Willkommen in vier Schritten (Du, Alter, Dein Start, Los geht's)
  UI->>SV: completeOnboardingAction
  SV->>DB: users.onboarded_at, Position, Stadt, Geburtsdatum wird nicht gespeichert
  A->>UI: Team gründen
  UI->>SV: createTeam
  SV->>DB: teams, team_members mit Rolle admin
  A->>UI: Einladungslink erzeugen
  SV->>DB: invites mit Token und Ablauf
  A-->>P: Link per WhatsApp mit Vorschau
  P->>UI: Link öffnen, anmelden, Willkommen (Beitritt mit gemerkter Absicht)
  UI->>SV: joinTeam Token
  SV->>DB: team_members, Token prüfen (Versuchs-Limit je Konto)
  A->>UI: Spiel ausschreiben: Stadt, Zeit, Dauer, Stärke, sichtbar (Assistent oder Formular)
  SV->>DB: match_requests status offen
  B->>UI: Offene Spiele filtern, Gesuch annehmen
  UI->>SV: acceptRequest
  SV->>DB: Transaktion: request matched, match lobby, audit_log
  SV->>PUSH: Benachrichtigung an Team A und B
  SV->>RT: Lobby-Kanal geöffnet
  A->>UI: Lobby öffnen, Uhrzeit abstimmen
  A->>UI: Hallenwahl (Veto, Halle streichen)
  B->>UI: Halle streichen, bis eine Halle bleibt
  SV->>DB: match_veto_halls, match_hall_requests (Zusage der Halle)
  P->>UI: Beitreten und Bereit
  UI->>SV: setReady
  SV->>DB: match_participants.ready_at
  SV->>RT: Teilnehmerliste an alle
  F->>UI: Lobby eines Teams mit freiem Platz, als Einspringer beitreten
  SV->>DB: dauerhaft Mitglied des Teams (team_members), participants mit is_substitute, Grenzen je Konto
  SV->>RT: Teilnehmerliste aktualisiert
  Note over SV,DB: Prüfung läuft laufend: mindestens 4 bereit je Team, Frist 48 Stunden vor Anstoß
  SV->>DB: Status confirmed zur Frist, wenn genug bereit und die Halle zugesagt hat
  SV->>PUSH: Countdown-Erinnerungen
  Note over A,B: Anstoß
  A->>UI: Tore erfassen mit Torschütze und Minute
  UI->>SV: addEvent
  SV->>DB: match_events
  SV->>RT: Livescore für Zuschauer
  A->>UI: Endergebnis melden
  SV->>DB: match_results confirmed_home
  B->>UI: Bestätigen oder widersprechen
  alt bestätigt
    SV->>DB: confirmed_away, Status played
    SV->>SV: Elo, Statistik, Abzeichen, Bericht-Karte
    SV->>PUSH: Ergebnis und Revanche-Angebot
  else widersprochen
    SV->>DB: disputed true
    SV->>PA: Aufgabe Streitfall
    PA->>SV: Entscheidung
    SV->>DB: Ergebnis gesetzt, audit_log
  end
```

---

## 5. Datenmodell (ER, Ist-Stand 2026-12-03)

Aus den Fremdschlüsseln der Schema-Dateien `src/db/schema*.ts` erzeugt (nur Beziehungen, ohne Spalten; Spalten und Typen stehen in den Schema-Dateien und den Migrationen unter `drizzle/`). **81 Tabellen.** Das frühere Diagramm dieses Abschnitts (Phase 1 bis 4) enthielt 15 Entitäten, die es nicht gibt (zum Beispiel `wallet_accounts`, `venue_slots`, `seasons`, `standings`, `tournament_entries`, `sponsor_placements`, `free_player_wishes`), und kannte rund 55 vorhandene Tabellen nicht; es ist ersetzt. Das Guthaben-Modell ist entfernt (kein `wallet_accounts`); `ledger_entries`, `promo_codes` und `promo_redemptions` liegen als Altbestand weiter im Schema.

### 5.1 Kern: Konten, Teams, Spielsuche, Spiele, Ergebnisse, Zahlungen (Karte) (`schema.ts`)

```mermaid
erDiagram
  MATCHES ||--o{ MATCH_EVENTS : "match_id"
  MATCHES ||--o{ MATCH_PARTICIPANTS : "match_id"
  MATCHES ||--o{ MATCH_RESULTS : "match_id"
  MATCHES ||--o{ PAYMENT_CHARGES : "match_id"
  MATCHES ||--o{ PAYMENT_DISPUTES : "match_id"
  MATCHES ||--o{ PAYMENT_REFUNDS : "match_id"
  MATCHES ||--o{ PAYMENT_SETUP_INTENTS : "match_id"
  MATCHES ||--o{ REMINDERS_SENT : "match_id"
  MATCH_REQUESTS ||--o{ MATCHES : "request_id"
  NOTIFICATIONS ||--o{ DELIVERY_LOG : "notification_id"
  PAYMENT_CHARGES ||--o{ PAYMENT_CHARGE_ATTEMPTS : "charge_id"
  PAYMENT_CHARGES ||--o{ PAYMENT_DISPUTES : "charge_id"
  PAYMENT_CHARGES ||--o{ PAYMENT_REFUNDS : "charge_id"
  PAYMENT_DISPUTES ||--o{ PAYMENT_DISPUTE_ENTRIES : "dispute_row_id"
  TEAMS ||--o{ INVITES : "team_id"
  TEAMS ||--o{ MATCHES : "away_team_id"
  TEAMS ||--o{ MATCHES : "home_team_id"
  TEAMS ||--o{ MATCH_EVENTS : "team_id"
  TEAMS ||--o{ MATCH_PARTICIPANTS : "team_id"
  TEAMS ||--o{ MATCH_REQUESTS : "target_team_id"
  TEAMS ||--o{ MATCH_REQUESTS : "team_id"
  TEAMS ||--o{ PAYMENT_CHARGES : "slot_team_id"
  TEAMS ||--o{ TEAM_MEMBERS : "team_id"
  USERS ||--o{ AUDIT_LOG : "actor_id"
  USERS ||--o{ INVITES : "created_by"
  USERS ||--o{ MATCH_EVENTS : "created_by"
  USERS ||--o{ MATCH_EVENTS : "user_id"
  USERS ||--o{ MATCH_PARTICIPANTS : "covered_by_user_id"
  USERS ||--o{ MATCH_PARTICIPANTS : "user_id"
  USERS ||--o{ MATCH_RESULTS : "decided_by"
  USERS ||--o{ MATCH_RESULTS : "submitted_by"
  USERS ||--o{ NOTIFICATIONS : "user_id"
  USERS ||--o{ NOTIFICATION_PREFS : "user_id"
  USERS ||--o{ PAYMENT_CHARGES : "payer_user_id"
  USERS ||--o{ PAYMENT_CHARGES : "user_id"
  USERS ||--o{ PAYMENT_DISPUTES : "payer_user_id"
  USERS ||--o{ PAYMENT_ERASURE_TASKS : "user_id"
  USERS ||--o{ PAYMENT_PROFILES : "user_id"
  USERS ||--o{ PAYMENT_REFUNDS : "user_id"
  USERS ||--o{ PAYMENT_SETUP_INTENTS : "user_id"
  USERS ||--o{ PUSH_SUBSCRIPTIONS : "user_id"
  USERS ||--o{ TEAMS : "created_by"
  USERS ||--o{ TEAM_MEMBERS : "user_id"
```

### 5.2 Statistik, Elo, Abzeichen, Zuverlässigkeit (`schema-community.ts`)

```mermaid
erDiagram
  MATCHES ||--o{ LATE_CANCELS : "match_id"
  MATCHES ||--o{ MATCH_FINALIZATIONS : "match_id"
  MATCHES ||--o{ MVP_VOTES : "match_id"
  MATCHES ||--o{ RATING_HISTORY : "match_id"
  MATCHES ||--o{ USER_BADGES : "match_id"
  TEAMS ||--o{ TEAM_STATS : "team_id"
  USERS ||--o{ LATE_CANCELS : "user_id"
  USERS ||--o{ MVP_VOTES : "candidate_id"
  USERS ||--o{ MVP_VOTES : "voter_id"
  USERS ||--o{ PLAYER_STATS : "user_id"
  USERS ||--o{ USER_BADGES : "user_id"
  USERS ||--o{ USER_RELIABILITY : "user_id"
```

### 5.3 Inhalte: Kommentare, Medien, Meldungen, Verwarnungen, Hallenbewertungen (`schema-content.ts`)

```mermaid
erDiagram
  COMMENTS ||--o{ COMMENT_REPORTS : "comment_id"
  MATCHES ||--o{ VENUE_REVIEWS : "match_id"
  TOURNAMENTS ||--o{ VENUE_REVIEWS : "tournament_id"
  USERS ||--o{ COMMENTS : "author_id"
  USERS ||--o{ COMMENT_REPORTS : "reporter_id"
  USERS ||--o{ FREE_PLAYER_POSTS : "user_id"
  USERS ||--o{ MEDIA : "owner_id"
  USERS ||--o{ USER_WARNINGS : "by_id"
  USERS ||--o{ USER_WARNINGS : "user_id"
  USERS ||--o{ VENUE_REVIEWS : "user_id"
  USERS ||--o{ VENUE_REVIEW_REPORTS : "reporter_id"
  VENUES ||--o{ VENUE_REVIEWS : "venue_id"
  VENUE_REVIEWS ||--o{ VENUE_REVIEW_REPORTS : "review_id"
```

### 5.4 Halle, Preise, Buchung, Beweisprotokoll, Rechnungen, Altbestand Ledger (`schema-finance.ts`)

```mermaid
erDiagram
  BOOKING_EVIDENCE ||--o{ BOOKING_EVIDENCE_REASON_TEXT : "evidence_id"
  BOOKING_EVIDENCE ||--o{ EVIDENCE_ACTOR : "evidence_id"
  INVOICES ||--o{ INVOICE_DELIVERIES : "invoice_id"
  INVOICES ||--o{ INVOICE_LINES : "invoice_id"
  LEDGER_ENTRIES ||--o{ EXPENSES : "ledger_entry_id"
  MATCHES ||--o{ BOOKING_JOBS : "match_id"
  MATCHES ||--o{ EXPENSES : "match_id"
  MATCHES ||--o{ LEDGER_ENTRIES : "match_id"
  MATCHES ||--o{ MATCH_COMMISSIONS : "match_id"
  MATCHES ||--o{ PENDING_REFUNDS : "match_id"
  MATCHES ||--o{ RECEIPTS : "match_id"
  PAYMENTS ||--o{ LEDGER_ENTRIES : "payment_id"
  PAYMENTS ||--o{ PROMO_REDEMPTIONS : "payment_id"
  PAYMENTS ||--o{ RECEIPTS : "payment_id"
  PROMO_CODES ||--o{ PROMO_REDEMPTIONS : "code_id"
  USERS ||--o{ BOOKING_JOBS : "assignee_id"
  USERS ||--o{ EXPENSES : "created_by"
  USERS ||--o{ LEDGER_ENTRIES : "actor_id"
  USERS ||--o{ LEDGER_ENTRIES : "credit_user_id"
  USERS ||--o{ LEDGER_ENTRIES : "debit_user_id"
  USERS ||--o{ PAYMENTS : "user_id"
  USERS ||--o{ PENDING_REFUNDS : "user_id"
  USERS ||--o{ PROMO_CODES : "created_by"
  USERS ||--o{ PROMO_REDEMPTIONS : "user_id"
  USERS ||--o{ RECEIPTS : "user_id"
  USERS ||--o{ SETTINGS : "updated_by"
  USERS ||--o{ VENUES : "approval_decided_by"
  USERS ||--o{ VENUE_ACCESS : "assigned_by"
  USERS ||--o{ VENUE_ACCESS : "user_id"
  VENUES ||--o{ BOOKING_JOBS : "venue_id"
  VENUES ||--o{ INVOICES : "venue_id"
  VENUES ||--o{ MATCH_COMMISSIONS : "venue_id"
  VENUES ||--o{ PRICE_RULES : "venue_id"
  VENUES ||--o{ VENUE_ACCESS : "venue_id"
  VENUES ||--o{ VENUE_CLOSURES : "venue_id"
  VENUES ||--o{ VENUE_OPENING_HOURS : "venue_id"
```

### 5.5 Ligen, Turniere, Profi-Tag, Sponsoren, Challenge (`schema-league.ts`)

```mermaid
erDiagram
  LEAGUES ||--o{ LEAGUE_TEAMS : "league_id"
  MATCHES ||--o{ PRO_APPLICATIONS : "match_id"
  MATCHES ||--o{ TOURNAMENT_MATCHES : "match_id"
  PRO_EVENTS ||--o{ PRO_APPLICATIONS : "event_id"
  SPONSORS ||--o{ TEAM_SPONSORS : "sponsor_id"
  TEAMS ||--o{ LEAGUES : "champion_team_id"
  TEAMS ||--o{ LEAGUE_TEAMS : "team_id"
  TEAMS ||--o{ PRO_APPLICATIONS : "team_id"
  TEAMS ||--o{ PRO_EVENTS : "pro_team_id"
  TEAMS ||--o{ TEAM_SPONSORS : "team_id"
  TEAMS ||--o{ TOURNAMENTS : "winner_team_id"
  TEAMS ||--o{ TOURNAMENT_MATCHES : "shootout_winner"
  TEAMS ||--o{ TOURNAMENT_MATCHES : "team_a"
  TEAMS ||--o{ TOURNAMENT_MATCHES : "team_b"
  TEAMS ||--o{ TOURNAMENT_PLAYERS : "team_id"
  TEAMS ||--o{ TOURNAMENT_TEAMS : "team_id"
  TOURNAMENTS ||--o{ TOURNAMENT_MATCHES : "tournament_id"
  TOURNAMENTS ||--o{ TOURNAMENT_PLAYERS : "tournament_id"
  TOURNAMENTS ||--o{ TOURNAMENT_TEAMS : "tournament_id"
  USERS ||--o{ LEAGUES : "created_by"
  USERS ||--o{ PRO_APPLICATIONS : "applied_by"
  USERS ||--o{ PRO_EVENTS : "created_by"
  USERS ||--o{ TOURNAMENTS : "organizer_id"
  USERS ||--o{ TOURNAMENT_PLAYERS : "covered_by_user_id"
  USERS ||--o{ TOURNAMENT_PLAYERS : "paid_by"
  USERS ||--o{ TOURNAMENT_PLAYERS : "user_id"
  USERS ||--o{ TOURNAMENT_TEAMS : "captain_id"
  USERS ||--o{ TOURNAMENT_TEAMS : "paid_by"
```

### 5.6 Spiel suchen, Hallenwahl (Veto), Termin, Lobby-Einladungen (`schema-matchmaking.ts`)

```mermaid
erDiagram
  MATCHES ||--o{ GAME_INVITES : "match_id"
  MATCHES ||--o{ MATCHMAKING_QUEUE : "match_id"
  MATCHES ||--o{ MATCH_CLIPS : "match_id"
  MATCHES ||--o{ MATCH_HALL_REQUESTS : "match_id"
  MATCHES ||--o{ MATCH_OPTIONS : "match_id"
  MATCHES ||--o{ MATCH_OPTION_VOTES : "match_id"
  MATCHES ||--o{ MATCH_VETO_HALLS : "match_id"
  MATCHMAKING_QUEUE ||--o{ QUEUE_PARTICIPANTS : "queue_id"
  MATCH_OPTIONS ||--o{ MATCH_OPTION_VOTES : "option_id"
  TEAMS ||--o{ MATCHMAKING_QUEUE : "team_id"
  TEAMS ||--o{ MATCH_OPTIONS : "proposed_by_team"
  TEAMS ||--o{ MATCH_OPTION_VOTES : "team_id"
  TEAMS ||--o{ MATCH_VETO_HALLS : "banned_by_team"
  USERS ||--o{ GAME_INVITES : "created_by"
  USERS ||--o{ MATCHMAKING_QUEUE : "created_by"
  USERS ||--o{ MATCH_CLIPS : "user_id"
  USERS ||--o{ MATCH_HALL_REQUESTS : "answered_by"
  USERS ||--o{ MATCH_OPTION_VOTES : "voted_by"
  USERS ||--o{ QUEUE_PARTICIPANTS : "user_id"
```

**Tabellen ohne Fremdschlüssel zu anderen Tabellen:** `stripe_events`, `invoice_number_counters`, `booking_evidence_counter`, `city_challenge_results`.

---

## 6. Geldfluss (Kartenmodell, Ist-Stand 2026-12-03)

Das Guthaben-Modell (Aufladen, Rabattcodes, PayPal) ist entfernt (012 M6a/M6b); es gilt das **Kartenmodell mit Stripe** (Vertrag 012). **Am Start sind die Zahlungen AUS** (`payments_enabled`): Spiele und Turniere sind kostenlos, nichts wird abgebucht; der Kartenschalter `card_payments_enabled` ist die Notabschaltung. Betrieb und Schalter: `docs/BETRIEB.md`, „Zahlungen einschalten“. Die Beträge (60 Minuten 80 EUR, 90 Minuten 110 EUR) kommen aus `price_rules`.

```mermaid
flowchart TD
  classDef money fill:#b8860b,color:#fff
  classDef sys fill:#1d5fa8,color:#fff
  classDef adm fill:#a83f3f,color:#fff
  classDef ext fill:#444,color:#fff

  START(["Zahlungen AN: Spiel oder Turnier mit Preis"]):::sys
  START --> CALC["Anteil je zahlendem Spieler = Hallenpreis geteilt durch Spielerzahl, mindestens 0,50 EUR"]:::sys
  CALC --> CARD["Spieler hinterlegt eine Karte (SetupIntent, Mandat), 'Bereit' heißt Karte hinterlegt"]:::ext
  CARD --> FIX["Beide Captains bestätigen: Preis steht fest (fixShare)"]:::sys
  FIX --> JOB["Job card-charges (alle 5 Minuten): zur Frist 48 Stunden vor Anstoß, bei kürzerem Vorlauf sofort"]:::sys
  JOB --> CHARGE["Abbuchung je Spieler genau einmal (payment_charges)"]:::ext
  CHARGE --> OK{"Erfolgreich?"}
  OK -- ja --> LEDGER["Hauptbuch (ledger_entries, unveränderlich), Gebühr nachgebucht, Beleg als PDF (receipts)"]:::money
  OK -- nein --> GRACE["Nachzahlfenster: höchstens 2 Stunden oder bis Anstoß minus 1 Stunde; 3-D-Secure-Freigabe möglich"]:::sys
  GRACE --> RETRY{"Gelöst?"}
  RETRY -- ja --> CHARGE
  RETRY -- nein --> SUBST["Platz wird frei: Nachrücker von der Warteliste oder 'Anteil übernehmen' durch einen Mitspieler"]:::sys
  SUBST --> CHARGE
  LEDGER --> BOOK["Buchungsauftrag: Halle wird gebucht (booking_jobs)"]:::adm
  BOOK --> VENUE["Hallenmiete, Provision je Halle (Standard 10 Prozent), monatliche Sammelrechnung"]:::adm
  VENUE --> PLAY(["Spiel findet statt"]):::sys

  START --> CANCEL{"Absage?"}
  CANCEL -- vor der Abbuchung --> CAP["Captain sagt ab, nichts wird abgebucht"]:::sys
  CANCEL -- nach der Abbuchung --> ADM1["Nur Admin 1 sagt ab und erstattet den vollen Betrag auf die Karte (payment_refunds)"]:::adm
  ADM1 --> REFUND["Rückbuchung im Hauptbuch erst nach Stripe-Bestätigung; Neuversuch oder Abschreiben bei Fehlschlag"]:::money
  CHARGE --> DISPUTE["Zahlungsstreit (payment_disputes): Webhook, Admin 1 entscheidet"]:::adm

  LEDGER --> REPORT["Finanz-Reporting (Admin 1): je Spiel, je Spieler, Monatsabschluss, CSV, Alarme"]:::adm
  REFUND --> REPORT
```

Altbestand: Spiele mit `legacy_share_model` sind bei eingeschalteten Zahlungen stillgelegt; Altgeld wird nicht mehr bewegt (Salden-Guard vor dem Einschalten, `BETRIEB.md`). Die Hallen-Übersicht blendet „Durchlaufgeld (vorgemerkt)“ bei Zahlungen AUS aus, solange nichts vorgemerkt ist (#647).

---

## 7. Rollen und Rechte (Ist-Stand 2026-12-03)

Nach `src/lib/roles.ts` (`GRANTS`, `OWNER_GRANTS`) und `src/db/schema.ts`. Die Teilrollen Moderator, Finanzen und Hallen-Buchung geben **keine Rechte mehr** (Vertrag 009 M1, Entscheid t9); es gibt Spieler, Admin 2 und Admin 1. Die Rechte der Seiten und Aktionen prüft der Server (`requireUser`, `requirePermission`, Fachfunktionen); Menüs und Knöpfe sind nur Anzeige. Genaue Inventur der Prüfstellen: `docs/sicherheit/rechte-inventur.md`.

```mermaid
flowchart LR
  classDef r fill:#1d5fa8,color:#fff
  classDef p fill:#222,color:#9fe

  GA["Gast"]:::r --> GAP["Lesen: Teams, Turniere, Spiele (öffentliche), Hilfe, Rechtliches; Profile nur gast-sichtbare, ohne Spiele"]:::p
  SP["Spieler (eingerichtetes Konto)"]:::r --> SPP["Profil bearbeiten, Team beitreten, Lobby, bereit machen, Einspringer, Spieler des Spiels, melden, kommentieren"]:::p
  SP --> GA
  CAP["Captain (Team-Admin, team_members.role = admin)"]:::r --> CAPP["Team verwalten, einladen, Spiel ausschreiben und annehmen, Termin und Halle, Ergebnis melden und bestätigen, Spiele absagen (vor der Abbuchung), Team zum Turnier anmelden"]:::p
  CAP --> SP
  VER["Veranstalter (users.is_organizer, Turnier-Organisator)"]:::r --> VERP["Eigene Turniere anlegen und verwalten, Abpfiff, Ergebnis entscheiden"]:::p
  VER --> SP
  HAL["Hallenbetreiber (venue_access je Halle)"]:::r --> HALP["Halle: Öffnungs- und Sperrzeiten, Mitarbeiter, Anfragen zusagen oder ablehnen"]:::p
  HAL --> SP
  A2["Admin 2 (role admin)"]:::r --> A2P["Dashboard, Spiele, Nutzer, Teams, Ligen, Profi-Tag, Sponsoren, Moderation, Buchungen, Hallen, Zahlungsstreit lesen; sperren, Profi-Kennzeichen, Teams verifizieren und zusammenführen"]:::p
  A2 --> CAP
  A1["Admin 1 (role admin und is_owner, genau ein Konto)"]:::r --> A1P["zusätzlich Finanzen, Einstellungen (Schalter, Look), Rollenverwaltung, Beweisprotokoll, Absage mit Erstattung nach der Abbuchung"]:::p
  A1 --> A2
  AUD["Jede Admin-Änderung"] --> AUDP["audit_log mit vorher und nachher"]:::p
  A2 --> AUD
  A1 --> AUD
```

Profi: Das Kennzeichen „Profi“ (`users.is_verified_pro`) setzt ein Admin; es ist **keine Rolle** mit Rechten. Plattform-Admins sind von der Betriebsart „nur Turniere“ ausgenommen.

---

## 8. Admin-Dashboard im Überblick (Ist-Stand 2026-12-03)

Menüpunkte und Berechtigungen nach `src/app/admin/layout.tsx` (`NAV`): ein Punkt erscheint nur mit der Berechtigung, jede Seite prüft sie selbst (`requirePermission`). Bei eingeschaltetem Look: Seitenleiste ab 1024 px (Abschnitt 11.4).

```mermaid
mindmap
  root((Admin))
    Übersicht - dashboard
      Aufgaben - Streitfall, gescheiterte Erstattung, ohne Ergebnis
      Kennzahlen
    Admin 2 und Admin 1 - admin
      Spiele
        absagen, Ergebnis überschreiben mit Protokoll
      Nutzer
        Sperren und Entsperren, Profi-Kennzeichen
      Teams
        verifizieren, zusammenführen
      Ligen, Profi-Tag, Sponsoren
      Zahlungsstreit
    Moderation - moderation
      Meldungen, Kommentare ausblenden, Verwarnung
    Buchung - booking
      Buchungen - Aufträge
      Hallen - Hallen, Anfragen
    Nur Admin 1 - finance, owner
      Finanzen
        je Spiel und Turnier, Ausgaben, Rechnungen, Erstattung, Export
      Beweise - Beweisprotokoll
      Einstellungen - Schalter - Look, Zahlungen, Karte, Notabschaltung
    Protokoll - admin
      Änderungsprotokoll durchsuchen
```

Nicht mehr vorhanden: Rabattcodes (`/admin/codes`), Rollenverwaltung als eigene Seite, Aufgabenseite (Aufgaben stehen auf `/admin`), „Guthaben-Gesamtschuld“ (die Finanzseite zeigt nur noch „Offene Guthaben (Schuld an Spieler)“ als Altbestand, Backlog siehe `ARCHITEKTUR.md` 12a).

---

## 9. Phasen und Abhängigkeiten (Stand 2026-12-03)

Die Phasen sind die Reihenfolge der Konzeption. Der Stand je Baustein steht im Text des Knotens: **gebaut**, **hinter Schalter** (Standard AUS), **am Start aus** (Betriebsart „nur Turniere“ oder Zahlungen AUS), **entfernt** (Altmodell) oder **nicht gebaut**. Maßgeblich bleiben Code und `docs/loop/GO-LIVE-AUDIT.md`.

```mermaid
flowchart LR
  classDef p1 fill:#1f7a3a,color:#fff
  classDef p2 fill:#b8860b,color:#fff
  classDef p3 fill:#1d5fa8,color:#fff
  classDef p4 fill:#7a3fa8,color:#fff
  classDef p5 fill:#a83f3f,color:#fff

  subgraph PH1["Phase 1: Fundament"]
    direction TB
    a1["Login Google (Apple optional), Willkommen in vier Schritten, ab 16: gebaut"]:::p1
    a2["Profile (Mitglieder, Gäste auf Wahl): gebaut"]:::p1
    a3["Teams und Einladungslinks, Einspringer, Team-Pflicht: gebaut"]:::p1
    a4["Spiel suchen (Assistent hinter Schalter), Mitspieler finden: gebaut, am Start aus"]:::p1
    a5["Lobby mit Echtzeit, Bereit, Hallenwahl, Countdown: gebaut, am Start aus"]:::p1
    a6["Ergebnis, Torschützen, Bestätigung, Streitfall: gebaut"]:::p1
    a7["Wiederkehrende Spiele: nicht gebaut; Revanche: gebaut"]:::p1
    a8["Benachrichtigungen (Push, E-Mail): gebaut"]:::p1
    a9["Admin: Aufgaben, Spiele, Nutzer, Protokoll: gebaut"]:::p1
    a10["Testdaten (Seeds), Sentry (optional), i18n teilweise (Hilfe DE/EN): gebaut"]:::p1
    a1 --> a2 --> a3 --> a4 --> a5 --> a6 --> a7
    a1 --> a8
    a6 --> a9
  end

  subgraph PH2["Phase 2: Geld und Halle"]
    direction TB
    b1["Hauptbuch (ledger_entries, unveränderlich): gebaut"]:::p2
    b2["Preise und Anteil je Spieler (price_rules): gebaut"]:::p2
    b3["Karte (Stripe), Nachzahlfenster, Anteil übernehmen: gebaut, am Start aus"]:::p2
    b4["Guthaben, Aufladen, PayPal, Rabattcodes: entfernt"]:::p2
    b5["Absage mit Erstattung (nur Admin 1 nach der Abbuchung): gebaut, am Start aus"]:::p2
    b6["Hallen, Kalender, Mitarbeiter, Anfragen, Buchungsaufträge, Beweisprotokoll: gebaut"]:::p2
    b7["Belege als PDF: gebaut"]:::p2
    b8["Finanzseite, Rechnungen, Monatsabschluss: gebaut, am Start aus"]:::p2
    b9["Buchungs-Agent: Server-Code vorhanden, nicht in Betrieb"]:::p2
    b1 --> b2 --> b3
    b3 --> b5 --> b6 --> b9
    b1 --> b7 --> b8
  end

  subgraph PH3["Phase 3: Profile und Community"]
    direction TB
    c1["Statistik und Elo: gebaut"]:::p3
    c2["Teamseite: gebaut"]:::p3
    c3["Spielbericht-Karte (/api/karte): gebaut, Einschränkung bei Turnierspielen (Backlog 455)"]:::p3
    c4["Abzeichen und Zuverlässigkeit: gebaut"]:::p3
    c5["Fotos (aus bis zum Social-Media-Teil) und Hallenbewertung: gebaut"]:::p3
    c6["Kommentare moderiert, Meldesystem: gebaut"]:::p3
    c7["Rangliste je Stadt: gebaut, am Start aus"]:::p3
    c1 --> c2 --> c3
    c1 --> c4
    c1 --> c7
    c5 --> c6
  end

  subgraph PH4["Phase 4: Ligen, Turniere, Events"]
    direction TB
    d1["Ligen: gebaut, am Start aus"]:::p4
    d2["Stadt-Challenge: Server-Code, keine eigene Seite"]:::p4
    d3["Profi-Tag: gebaut, am Start aus"]:::p4
    d4["Turniere (K.-o.-System), kostenlos am Start: gebaut"]:::p4
    d5["Sponsoren: gebaut"]:::p4
    d1 --> d2
    d1 --> d4
    d3
    d5
  end

  subgraph PH5["Phase 5: Reichweite"]
    direction TB
    e1["Stream-Einbettung je Spiel: gebaut"]:::p5
    e2["OBS-Overlay (/overlay/[id]): gebaut, am Start aus"]:::p5
    e3["International: Hilfe DE/EN, Oberfläche teilweise; Englisch vor dem Einschalten kein Ziel"]:::p5
    e1 --> e2
  end

  PH1 --> PH2
  PH1 --> PH3
  PH2 --> PH4
  PH3 --> PH4
  PH4 --> PH5
```

---

## 10. Technischer Aufbau und Betrieb (Ist-Stand 2026-12-03)

```mermaid
flowchart TB
  classDef n fill:#1d5fa8,color:#fff
  classDef d fill:#222,color:#9fe
  classDef o fill:#444,color:#fff

  U["Browser und PWA auf Handy"]:::n
  U -->|HTTPS| CDN["Caddy (Reverse Proxy, HTTPS)"]:::o
  CDN --> NEXT["Next.js App: Server Components, Server Actions, Route Handlers (kein middleware)"]:::n
  NEXT --> AUTHJS["Auth.js: Google, Apple (optional), JWT-Session"]:::n
  NEXT --> DRIZZLE["Drizzle ORM und Migrationen (migrate-Dienst bei jedem Start)"]:::n
  DRIZZLE --> PGDB[("PostgreSQL")]:::d
  NEXT --> SSE["SSE-Endpunkte für Lobby, Spiel und Livescore"]:::n
  SSE --> PUBSUB[("Postgres LISTEN/NOTIFY, eine Verbindung je Prozess, kein Redis")]:::d
  NEXT --> JOBS["Zeitplaner (pg-boss) in der App: Erinnerungen, Auto-Absage, Ergebnisbestätigung, Abbuchung (card-charges), Aufräumen"]:::n
  JOBS --> PGDB
  NEXT --> MEDIA[("Medien in der Datenbank (Tabelle media)")]:::d
  NEXT --> STRIPE2["Stripe API und Webhooks (Zahlungen, am Start AUS)"]:::o
  NEXT --> MAIL2["E-Mail"]:::o
  NEXT --> WEBPUSH["Web-Push (web-push)"]:::o
  NEXT --> SENTRY2["Sentry (optional, nach Entscheid des Nutzers)"]:::o
  BACKUP["Tägliche Sicherung (Compose-Dienst), Kopie außerhalb des Servers nach Entwurf"]:::o --> PGDB

  subgraph QS["Qualität"]
    T1["Vitest: Unit (tests/unit) und Integration (tests/integration, lokale Test-Datenbank)"]:::o
    T2["Playwright: E2E in Shards, Kontrast- und Look-Messungen"]:::o
    T3["GitHub Actions: ci.yml, pr-check.yml, codeql.yml, gitleaks.yml"]:::o
    T4["Seed-Skripte je Ziel (scripts/seed-*.mts, nur lokale Test-DB)"]:::o
  end
  QS -.-> NEXT

  subgraph LOCAL["Lokale Entwicklung"]
    L1["npm run dev -p Port 3100 (Nutzer), Worker 3101 bis 3104; Postgres 5433, DB je Worker (soccaz_w1 bis soccaz_w4)"]:::o
    L2["Worktrees per scripts/worktree.mjs; Speicherregeln siehe Abschnitt 11.7"]:::o
  end
```

Betrieb auf einem Server (noch nicht eingerichtet): `docs/BETRIEB.md` und die Entwürfe in 11.6. Compose-Dienste: App, PostgreSQL, Caddy, Sicherung, optional Uptime Kuma (Profil `monitoring`).

---

## 11. Ist-Stand (Nachtrag 2026-12-03)

Nur gebaute Teile, mit Fundstelle im Code. Schalter stehen in der Tabelle `settings` (`getSetting`, `src/server/settings.ts`); Standard ist überall **AUS**. Betrieb und Einrichtung: `docs/BETRIEB.md`.

### 11.1 Betriebsart „nur Turniere“ (`TURNIER_ONLY=1`) und Schalter im Überblick

```mermaid
flowchart LR
  ENV["Umgebung: TURNIER_ONLY=1 (Standard AUS)"] --> SPERRE["gesperrte Pfade: Spielsuche, Lobby, Halle (Onboarding, Anfragen), Rangliste, Ligen, Profi-Tag, Overlay, Privatspiel"]
  ENV --> OFFEN["offen: Turniere, Teams, Profil, Anmeldung, Hilfe, Rechtliches; /halle nur mit Hallenzugang"]
  S1["look_start_enabled (Admin 1, /admin/einstellungen)"] --> LOOK["neuer Look: Hülle, Seiten, Admin-Oberfläche"]
  S2["suche_assistent_enabled (Einstellung, kein Admin-Knopf)"] --> ASS["Spiel suchen als Assistent"]
  S3["profile_index_enabled (Einstellung)"] --> IDX["Suchmaschinen für gast-sichtbare Profile"]
  S4["payments_enabled / card_payments_enabled"] --> PAY["Zahlungen, Karte (Standard AUS am Start)"]
```

- Eine Quelle für „gesperrt“: `src/lib/turnier-only.ts` (`pfadGesperrt`, `GESPERRT`); Navigation, Fußzeile, Seitensperre, Live-Kanäle und Sitemap lesen sie. Die Server-Aktionen der gesperrten Module prüfen unabhängig davon (`src/server/turnier-only.ts`): die Oberfläche allein ist kein Schutz. Plattform-Admins sind von der Sperre ausgenommen.
- Beim Start in Produktion warnt `turnierOnlyWarnung`, wenn der Wert weder `1` noch `0` ist.

### 11.2 Team-Pflicht
- **Turnier-Anmeldung nur mit vollständigem Team:** `registerTeam` ruft `requireTeamVollstaendig` (`src/server/team-pflicht.ts`); Mindestzahl `MIN_PLAYERS_PER_TEAM` = `MIN_READY_PER_TEAM` = 4 (`src/lib/lobby-rules.ts`, `src/server/tournaments.ts`). Die Karte „Dein Team hat erst n von 4 Spielern“ mit zwei Wegen (Einladungslink teilen, Mitspieler finden) zeigt die Anmeldeseite (`src/app/turniere/[id]/RegisterForm.tsx`, #643); der Server prüft weiter.
- **Einspringer werden dauerhaft Mitglied** des Teams mit freiem Platz (automatischer Beitritt, #585): höchstens `EINSPRINGER_PRO_TAG` = 3 Beitritte je Konto in 24 Stunden, `EINSPRINGER_AKTIV` = 5 gleichzeitige Einspringer-Mitgliedschaften, `MAX_TEAM_MEMBERS` = 20 je Team (`src/lib/lobby-rules.ts`, `src/server/teams.ts`, `einspringerGrenzenOk`); ein Team der Lobby braucht mindestens `EINSPRINGER_MIN_MITGLIEDER` = 2 Mitglieder, sonst Warteliste (`src/server/lobby.ts`).
- **Privatspiele nur zwischen Teams:** der Captain legt für sein vollständiges Team an, für den Gegner entsteht ein Platzhalter-Team ohne Mitglieder (`src/server/privategame.ts`); der Einladungslink geht an den Captain des Gegners.
- Sperrreihenfolge beim Zugriff auf Team und Turnier: `teamZeileSperrenOhneWarten` (`src/server/team-pflicht.ts`); Einzelheiten `docs/BETRIEB.md`, „Sperrreihenfolge“.

### 11.3 Profil für Gäste
- **Zwei getrennte Wahlen je Konto** (Schema `src/db/schema.ts`): `profile_public` (für angemeldete Mitglieder sichtbar) und `profile_guest_visible` (auch für Gäste); Gäste nur zusammen mit „für Mitglieder“ (CHECK `users_guest_visible_needs_public`); `profile_guest_decided_at` leer = nie gefragt. Gäste-Sicht nur ab 18 und nur auf ausdrückliche Wahl (Willkommen, Einstellungen).
- **Sichtbarkeitsregel an einer Stelle:** `istGastSichtbar` und `gastSichtbarWhere` (`src/server/profil-sicht.ts`): öffentlich, für Gäste gewählt, nicht gesperrt. `/spieler/[id]` leitet Gäste bei nicht gast-sichtbaren Profilen zur Anmeldung (kein Name im ausgelieferten HTML); angemeldete Mitglieder sehen bei privaten Profilen nur den Namen und „Dieses Profil ist nicht öffentlich.“
- **Umfang für Gäste** (Entscheid 2026-12-02, `GAST_SICHT_TEXT` in `src/lib/profil-gast.ts`): Name, Profilbild, Stadt, Position, Statistik, Spielstärke, Abzeichen und Teams; keine Spiele. Bekannte Abweichung: die Seite zeigt Gästen auch den Stadt-Rang und das Profi-Kennzeichen (Backlog 446).
- Suchmaschinen: Schalter `profile_index_enabled` (`profilIndexierungAn`), Standard AUS (`noindex`, robots-Sperre, nicht in der Sitemap).

### 11.4 Look-Schalter und Admin-Oberfläche
- **Schalter:** `look_start_enabled` (`lookAn()`, `src/server/look-schalter.ts`), Standard AUS; setzen nur Admin 1 unter `/admin/einstellungen` (`LookSchalter.tsx`, `setLookSchalterAction`, Protokoll `look.on`/`look.off`). Ein dunkler Lade-Fallback ist je Instanz kurz zwischengespeichert (`src/server/look-laden.ts`).
- **Wirkung:** Jede Seite im Look liest `await lookAn()` an **einer** Weiche; im AUS-Zweig bleibt das bisherige Markup Zeichen für Zeichen (durch Wächter-Tests gesichert). Bausteine: `src/components/look/` (`LookHuelle`, `LookSeite`, `LookFuss`, `LookBausteine`, `look.css`).
- **Admin im Look (L9):** `src/app/admin/layout.tsx` setzt die Hülle und das Attribut `data-admin-look`; `AdminNav` ist ab 1024 px eine Seitenleiste; Übersicht, Nutzer-, Moderations- und Protokollzeilen im Look (`AdminUebersichtLook`, `AdminListenLook`, `admin-look.css`). **Rechte unverändert** (`src/lib/roles.ts`): Menüpunkte nach `canUser`; Admin 2 ohne Finanzen und Einstellungen, Admin 1 (`is_owner`) mit Finanzen, Einstellungen und Rollenverwaltung. Die übrigen Admin-Seiten tragen nur die Haut.

### 11.5 Spiel suchen als Assistent
- **Schalter** `suche_assistent_enabled` (`sucheAssistentAn()`, `src/server/suche-assistent.ts`), Standard AUS, fehlersicher (bei Fehler gilt AUS). Einen Schalter in der Admin-Oberfläche gibt es **nicht**; er wird in der Tabelle `settings` gesetzt.
- **Einstieg an einer Stelle** (`sucheEinstieg`, `src/lib/suche-einstieg.ts`): AUS = „Spiel anbieten“ → `/matchmaking` (bisher); AN = „Spiel suchen“ → `/app/suche/neu` (Assistent in fünf Schritten: Art, Wann, Gegner, Sichtbar, Prüfen), Gäste über die Anmeldung mit Rücksprung. `/matchmaking` leitet bei AN weiter (`matchmakingZiel`).
- **Abschluss ohne eigene Rechtelogik:** `src/server/suche-assistent-actions.ts` leitet an die bestehenden Aktionen weiter (fester Termin: `createRequestAction`; flexibel: `joinQueueAction`); Anmeldung, Captain-Recht, Vorlauf, Obergrenzen und `TURNIER_ONLY` prüfen diese wie bisher.
- Liste und Details: `/suche`, `/suche/[id]` (Look L7a, #642). Konzept: `docs/ux/umbau-suche-assistent.md`, `docs/ux/umbau-suche-zusammenfuehrung.md`.

### 11.6 Server auf Hetzner: nur Entwürfe
Nichts ist eingerichtet oder eingebunden (#645). Papiere unter `docs/design/`: `hetzner-vorbereitung.md` (Übersicht), `go-live-runbook.md` (Einseiter für den Betreiber), `anmeldung-und-email.md`, `lasttest-plan.md`, `notfallblatt.md`, `sicherungs-probe.md`, `backup-verschluesselung.md`; Skript-Entwürfe `scripts/entwurf/*.entwurf` (`server-vorpruefung`, `env-vollstaendig`, `update-mit-pruefung`, `rueckweg`, `staging-pruefung`, `restore-probe`, `lasttest`, `backup-verschluesseln`, `kopie-aufraeumen`) mit Unit-Tests (`tests/unit/hetzner-entwurf.test.ts`, `notfall-entwurf.test.ts`, `restore-probe-entwurf.test.ts`, `betrieb-papiere.test.ts`). Server-Einrichtung bleibt eine Entscheidung des Betreibers.

### 11.7 Speicherregeln der Entwicklung (kein Teil der Anwendung)
Gelten für alle Agenten, damit die Entwicklungsrechner nicht ausgelastet sind (`CLAUDE.md` „Stolperfallen“, verschärft durch den Orchestrator ab 2026-12-03): lokal kein voller Unit-Lauf, nur die betroffenen Testdateien mit `--maxWorkers=2` (den vollen Lauf macht die CI); höchstens ein Dev-Server und ein Browser gleichzeitig im ganzen Team, Zuteilung durch den Task Manager; Server, Browser und Vitest sofort nach Gebrauch beenden; Port 3100 gehört dem Nutzer. Details: `docs/BETRIEB.md`, „Lokale Entwicklung: Speicherregeln“.

### 11.8 Push-Abo
- Beim Speichern eines Web-Push-Abos (`savePushSubscriptionAction`, `src/server/actions.ts`; `savePushSubscription`, `src/server/notifications.ts`) bestimmt allein die Sitzung das Konto. Aus dem Objekt des Browsers werden nur die benannten Felder übernommen (Endpunkt, zwei Schlüssel, dazu die gekürzte Browser-Kennung); der Endpunkt muss mit `https://` beginnen (#650).
- **Nur bekannte Push-Dienste** (`src/lib/push-adresse.ts`, #654): gespeichert und angeschrieben werden nur `https`-Adressen der Dienste von Google (FCM), Mozilla, Apple und Windows; geprüft beim Speichern und vor jedem Senden. Eine schon bekannte Adresse bekommt ein anderes Konto nur, wenn die Schlüssel zum gespeicherten Abo passen (dasselbe Gerät).

### 11.9 Weitere Härtungen (#654, #655)
- **Spieler-Anfrage nur einmal:** je Team und Eintrag höchstens eine Anfrage; Prüfung, Mitteilung und Protokoll laufen in einer Transaktion (`src/server/freeplayers.ts`).
- **Bilder hochladen und löschen** (`/api/media`): nur Anfragen, die erkennbar von der eigenen Seite kommen; die Größe wird am tatsächlich gelesenen Inhalt geprüft (`src/server/anfrage-schutz.ts`).
- **Sponsoren-Klicks** (`/api/sponsor/[id]`): gezählt werden höchstens 60 je Sponsor in 10 Minuten (im Speicher des Prozesses, ohne Angaben zum Besucher); darüber wird weitergeleitet, aber nicht gezählt.

---

## 12. Widersprüche der Diagramme zum Code: Liste und Stand der Berichtigung (2026-12-03)

**Berichtigt:** Die Abschnitte 1 bis 10 sind inzwischen an den Code angepasst (Code bleibt maßgeblich): 1 (Übersicht), 2 (Routen aus `page.tsx`), 3 (Zustände nach `matchStatus`/`requestStatus`), 4 (Sequenz), 5 (ER aus den Fremdschlüsseln, 81 Tabellen), 6 (Kartenmodell statt Guthaben), 7 (Rollen: Admin 1/Admin 2), 8 (Admin-Menü nach `NAV`), 9 (Stand je Baustein), 10 (technischer Aufbau). Die folgende Tabelle bleibt als **Beleg der damaligen Abweichungen** stehen (Spalte „Diagramm sagt“ = Stand vor der Berichtigung).

(Alte Überschrift: Widersprüche zwischen den Abschnitten 1 bis 10 und dem Code, Stand 2026-12-03.)

Gelesen gegen `src/app/**/page.tsx`, `src/lib/roles.ts`, `src/db/schema*.ts`, `package.json`, `src/auth.ts`; nichts ausgeführt. **Nach der Berichtigung nicht gegen jede Route und jeden Zustand im Browser geprüft;** Abschnitt 3 und 4 sind vereinfacht und nennen Einzelheiten nur dort, wo ich sie am Code gelesen habe (`src/server/lobby.ts`, `results.ts` nicht Zeile für Zeile).

| Nr | Abschnitt | Diagramm sagt | Code sagt | Fundstelle |
|---|---|---|---|---|
| W1 | 2 | Routen `/app/guthaben`, `/admin/codes`, `/admin/rollen`, `/admin/aufgaben` | keine dieser Seiten; Guthaben und Codes sind Altmodell (entfernt), Aufgaben stehen auf `/admin`, Rollen gibt es nur als Admin 1/Admin 2 | `find src/app -name page.tsx`; `BETRIEB.md` („kein Guthaben mehr“) |
| W2 | 2 | `/app/profil`, `/app/spiele`, `/app/teams`, `/app/teams/id`, `/app/lobby/id`, `/app/ich-suche-spiel` | Meine Spiele ist `/app`; Profil bearbeiten unter `/app/einstellungen/profil`; Teamverwaltung unter `/teams/[slug]`; Lobby unter `/lobby/[id]`; nur `/app/teams/neu` existiert | Routenliste |
| W3 | 2 | `/challenge`, `/events`, `/admin/turniere` | keine Seiten (Ligen, Profi-Tag unter `/ligen`, `/profitag`; Overlay `/overlay/[id]`); Admin-Turniere unter `/admin/finanzen/turnier/[id]` | Routenliste |
| W4 | 2 | `/app/einstellungen`: „Benachrichtigungen, Datenexport, Konto löschen“ | Unterseiten `profil`, `benachrichtigungen`, `zahlung`, `daten`, `konto-loeschen` (T7) | `src/app/app/einstellungen/` |
| W5 | 2 | `/willkommen`: „Name, Stadt, Position, Alter 16+“ | vier Schritte (Du, Alter, Dein Start mit Einstiegsweiche, Los geht's); Geburtsdatum wird nicht gespeichert | `src/app/willkommen/` |
| W6 | 2 | `/spieler/id` Profil für alle („Fakten, Abzeichen, Historie“) | Gäste sehen nur gast-sichtbare Profile (sonst Anmeldung), ohne Spiele; private Profile zeigen Mitgliedern nur den Namen | `src/app/spieler/[id]/page.tsx`, `profil-sicht.ts` |
| W7 | 2 | `/turniere` „Turniere gegen Gebühr“ | am Start kostenlos (Zahlungen AUS); Turniere mit Preis nur im Kartenmodell; nur K.-o.-System | `BETRIEB.md` „Turniere und Veranstalter“ |
| W8 | 2 | `/spiele/id/bericht` Spielbericht-Karte | keine Seite; die Karte kommt über `/api/karte/[id]` | `src/app/api/karte`, `spiele/[id]/page.tsx` |
| W9 | 2, 7 | keine Hallen-, Mitspieler-, Einladungs-Spielseiten | `/halle` (mit `/kalender`, `/mitarbeiter`, `/anfragen`), `/mitspieler`, `/spiel/[token]`, `/matchmaking`, `/hilfe`, `/kontakt` fehlen im Diagramm | Routenliste |
| W10 | 1, 6, 10 | Guthaben, Aufladen, PayPal, Rabattcodes, „Stripe, PayPal“ | Kartenmodell (Stripe); keine PayPal-Anbindung in `src/` gefunden; Tabellen `promo_codes`, `promo_redemptions` liegen noch im Schema (`schema-finance.ts`) | `package.json`, `schema-finance.ts` |
| W11 | 6 | Erstattung „aufs Guthaben“ | volle Erstattung auf die Karte; Ausnahme offener oder verlorener Zahlungsstreit | `BETRIEB.md` „Kartenzahlung“, Anlagenverzeichnis A3 |
| W12 | 7 | Teilrollen Moderator, Finanzen, Hallen-Buchung; „Platform-Admin … Codes“ | Teilrollen entfallen (Rolle gibt keine Rechte mehr); Admin 2 (`admin`) und Admin 1 (`is_owner`: Finanzen, Einstellungen, Rollen); Veranstalter = `users.is_organizer`; Hallenbetreiber über Hallenzugang | `src/lib/roles.ts` |
| W13 | 8 | Admin-Dashboard mit Codes, Rollen, Aufgaben | Menü: Übersicht, Spiele, Nutzer, Teams, Ligen, Profi-Tag, Sponsoren, Moderation, Finanzen, Zahlungsstreit, Buchungen, Hallen, Beweise, Einstellungen | `src/app/admin/layout.tsx` (NAV) |
| W14 | 10 | „Auth.js: Google“ | Google und, wenn eingeschaltet, Apple (`AUTH_APPLE_ID`, `APPLE_LOGIN_ENABLED`) | `src/auth.ts` |
| W15 | 10 | „Lokale Entwicklung heute: start-v2.ps1“ | die Datei liegt nicht im Repository; Start per `npm run dev -- -p <Port>`, Worktrees per `scripts/worktree.mjs` | `CLAUDE.md` |
| W16 | 10 | „Objekt-Speicher: Bilder, Belege, Karten“ | nicht geprüft; Karten liegen bei Stripe | offen |
| W17 | 1, 2 | Spielsuche „/suche … Herausfordern“ ohne Schalter | Einstieg über den Schalter `suche_assistent_enabled` (11.5); `/matchmaking` leitet bei AN weiter | `src/lib/suche-einstieg.ts` |


### 12a. Prüfung von `docs/BETRIEB.md` (Stand 2026-12-03)

`BETRIEB.md` ist weitgehend aktuell (Migrationen bis 0066, Kartenmodell, Pause, Sperrreihenfolge). In diesem Durchgang **ergänzt:** Spiel-suchen-Assistent mit seinem Schalter, Team-Pflicht-Grenzen, Admin-Oberfläche im Look, Hetzner-Entwürfe (#645), Speicherregeln der Entwicklung, Betriebshinweis zu `JOB_SECRET`, Abweichung Gäste-Sicht (Backlog 446). **Nur Abschnittsüberschriften und die genannten Abschnitte gegen den Code gelesen;** die übrigen rund 400 Zeilen sind nicht Zeile für Zeile geprüft.

| Nr | Abschnitt | Aussage | Beobachtung am Code | Art |
|---|---|---|---|---|
| B1 | Turniere und Veranstalter | „Startgelder liegen bis zum Turnierende auf dem Konto `tournament`“ | Das Hauptbuch kennt das Konto (`src/server/ledger.ts`, Typ `Account`); am Start sind Turniere kostenlos, die Aussage gilt nur mit Zahlungen AN | in `BETRIEB.md` ergänzt (nur mit Zahlungen AN) |
| B2 | Überwachung | „Geschäftszahlen (Spiele, Umsatz, Guthaben, Auszahlungen)“ | Die Finanzseite zeigt noch „Offene Guthaben (Schuld an Spieler)“ (`src/app/admin/finanzen/page.tsx:28`), das Guthaben-Modell ist sonst entfernt (siehe „kein Guthaben mehr“ im selben Dokument) | Wortlaut „Guthaben“ klären (Altbestand) |
| B3 | Erstinstallation | Schritt 6 setzt den ersten Admin mit `update users set role='admin'` | Admin 1 braucht zusätzlich `is_owner` (`src/lib/roles.ts`); der Abschnitt „Admin 1 festlegen“ weiter unten beschreibt das; Verweis fehlt im Schritt | in `BETRIEB.md` ergänzt (Admin 2 gegen Admin 1, Verweis) |
