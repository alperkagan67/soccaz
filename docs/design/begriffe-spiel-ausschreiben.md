# Spiel ausschreiben und Spiel suchen: Wortschärfung und Fundstellen (Vorbereitung der Umsetzung, Backlog 451)

Status: **Vorbereitung, nur Doku, kein Code.** Stand 2026-12-03, `origin/main` `d041da0c`. Verfasser: worker-2. Entscheid des Orchestrators (über den Task Manager, 2026-12-03; `docs/loop/ENTSCHEIDUNGEN-OFFEN.md` Nr. 6, Option c; Backlog 438, 439, 451): **„Spiel ausschreiben“ fürs Anlegen, „Spiel suchen“ nur für die Liste.** Dieses Papier schärft die Begriffe und listet jede sichtbare Fundstelle (Datei:Zeile) in `src/`, in der Hilfe und im Englischen; geändert wird hier nichts.

## 1. Die Begriffe (Vorschlag zur Aufnahme in `begriffe.md`)
| Begriff | Bedeutung (eine) | Wo | Verbotene Synonyme (für diese Bedeutung) |
|---|---|---|---|
| **Spiel ausschreiben** (Handlung) | Der Captain legt ein Gesuch nach einem Gegner an: Zeit, Dauer, Stärke, Sichtbarkeit; es steht danach unter „Offene Spiele“, oder nur über einen Link, wenn es privat ist. Dort heißt der Assistent und sein Abschlussknopf so. | Assistent `/app/suche/neu`, Einstieg „Spiel ausschreiben“, Fußzeile, Startseite, Leerzustände, Hilfe | „Spiel anbieten“, „Spielsuche erstellen“, „Spiel suchen“ (für das Anlegen), „Lobby aufmachen“ |
| **Ausschreibung** (Ding) | Das angelegte Gesuch (Datensatz `match_requests`, Seite `/suche/[id]`). Vorschlag; bis zur Bestätigung durch den Orchestrator steht in den Texten weiter „Spielsuche“ (siehe Abschnitt 4). | Detailseite, Fehlermeldungen, Benachrichtigung „Deine Ausschreibung wurde angenommen“ | „Spielsuche“ (Objekt), „Gegnersuche“ |
| **Spiel suchen** (Handlung) | Eine Liste ansehen und aus ihr ein Spiel annehmen: „Offene Spiele“. Nur dafür steht das Wort „suchen“. | Mitte der unteren Leiste (Ziel `/suche`), „Offene Spiele ansehen“, Hilfe | „Spiel suchen“ für das Anlegen |
| **Offene Spiele** (Liste) | Die öffentliche Liste der Ausschreibungen anderer Teams (`/suche`). Bleibt unverändert. | Liste, Titel, Navigation | „Offene Suchen“, „Offene Lobbys“ |
| **Teamspiel, Privatspiel, Turnier** (Spielarten) | Die drei Arten (`matches.kind`: `team`, `private`, `tournament`); bleiben. „Teamspiel“ ist **eine Spielart**, nicht der Name eines Menüpunkts zum Anlegen (438). | Spielarten-Karte, „Meine Spiele“, Halle | – |

**Englisch** (Entscheid Orchestrator, i18n bleibt vor dem Einschalten kein Ziel; Vorschlag): „Spiel ausschreiben“ = *post a game* (so steht es schon in `home.noRequestsSuche`), „Ausschreibung“ = *posting* bzw. *open game posting*, „Spiel suchen“ = *find a game* (nur Liste), „Offene Spiele“ = *open games*. Heute steht *offer a game* für das Anlegen (`footer.matchmaking`, `home.matchmaking`, Hilfe).

## 2. Was sich an der Navigation entscheiden muss (438)
Heute führen „Teamspiel“ (links, `nav.teamGame`) und „Spiel suchen“ (Mitte, `nav.findGame`) zum selben Formular. Nach dem Entscheid: Mitte = **Liste** (`/suche`), links = **Anlegen**, benannt „Spiel ausschreiben“ (oder „Ausschreiben“ in der Leiste, wenn das Feld schmal ist). Offen, kein Wortentscheid: ob die Leiste den Eintrag „Teamspiel“ behält, solange `/app/suche/neu` zwischen Spielarten wählen lässt (`src/app/suche/page.tsx`, „Auswahlschritt“).

## 3. Fundstellen (sichtbarer Text; Kommentare nur dort, wo sie das Wort nennen)
Gesucht wurde in `src/**/*.ts(x)` nach: Spiel suchen, Spiel anbieten, ausschreib*, Teamspiel, Gegnersuche, Spielsuche, Offene/Offenes Spiel(e), Sei die Erste und den englischen Entsprechungen (Find/Offer a game, open games, game search, Team game). **95 Zeilen in 34 Dateien**, gruppiert nach der Rolle des Wortes. Die Spalte „Soll“ ist ein Vorschlag nach Abschnitt 1.

### Anlegen

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 1 | `src/app/app/MeineSpieleLook.tsx:139` | <LookMeldung art="empty" titel="Noch keine Spiele" grund="Sobald ihr ein Spiel habt, steht es hier." aktion={stand.action?.href === "/suche" ? undefin | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 2 | `src/app/app/look-vorschau/page.tsx:39` | <StateMessage kind="empty" title="Noch keine Spiele" reason="So sieht ein leerer Zustand im Look aus." action={{ label: "Spiel suchen", href: "/suche" | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 3 | `src/app/app/suche/neu/SucheAssistent.tsx:215` | titel="Spiel suchen" | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 4 | `src/app/app/suche/neu/SucheAssistent.tsx:218` | abschlussLabel="Spiel suchen" | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 5 | `src/app/app/suche/neu/page.tsx:13` | return { title: (await sucheAssistentAn()) ? "Spiel suchen" : "Spiel mit festem Termin suchen" }; | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 6 | `src/app/dev/komponenten/page.tsx:85` | <StateMessage kind="empty" title="Noch keine Spiele" reason="Du hast noch kein Spiel in deiner Nähe gebucht." action={{ label: "Spiel suchen", href: " | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 7 | `src/app/matchmaking/QueueForm.tsx:15` | <ActionForm action={joinQueueAction} submit="Spiel anbieten"> | „Spiel ausschreiben“ |
| 8 | `src/app/matchmaking/page.tsx:16` | export const metadata: Metadata = { title: "Spiel anbieten" }; | „Spiel ausschreiben“ |
| 9 | `src/app/matchmaking/page.tsx:35` | <h1 className="text-3xl font-bold">Spiel anbieten</h1> | „Spiel ausschreiben“ |
| 10 | `src/app/matchmaking/page.tsx:101` | <Link href="/anmelden?next=/matchmaking" className="btn btn-primary w-full">Anmelden und Spiel anbieten</Link> | „Spiel ausschreiben“ |
| 11 | `src/app/page.tsx:62` | {/* Eine Hauptaktion (AC-30 b): Angemeldete gehen weiter zu Meine Spiele, Gäste starten. Alles andere ist ruhig (ghost); "Spiel anbieten" steht in der | „Spiel ausschreiben“ |
| 12 | `src/lib/hilfe-texte.ts:61` | p("**Spiel anbieten:** Der Captain gibt Stadt, Dauer sowie Tag und Zeitraum an. Das Spiel steht dann für alle sichtbar unter „Offene Spiele“. Ein ande | „Spiel ausschreiben“ |
| 13 | `src/lib/hilfe-texte.ts:171` | p("**Offer a game:** The Captain gives the city, the duration, and the day and time window. The game then appears for everyone under “Open games”. Ano | „Post a game“ |
| 14 | `src/lib/hilfe-texte.ts:172` | p("**Find a game:** You create a game with a fixed date yourself. Other teams see it and accept it. Or you challenge a specific team directly."), | Hilfe EN: Anlegen heißt „Post a game“, „Find a game“ nur für die Liste |
| 15 | `src/lib/i18n.ts:47` | "footer.matchmaking": "Spiel anbieten", | „Spiel ausschreiben“ |
| 16 | `src/lib/i18n.ts:62` | "home.matchmaking": "Spiel anbieten", | „Spiel ausschreiben“ |
| 17 | `src/lib/i18n.ts:226` | "footer.matchmaking": "Offer a game", | „Post a game“ |
| 18 | `src/lib/i18n.ts:241` | "home.matchmaking": "Offer a game", | „Post a game“ |
| 19 | `src/lib/suche-einstieg.ts:6` | export const EINSTIEG_ALT: SucheEinstieg = { href: "/matchmaking", label: "Spiel anbieten" }; | „Spiel ausschreiben“ |
| 20 | `src/lib/suche-einstieg.ts:11` | return { href: angemeldet ? SUCHE_ASSISTENT_PFAD : `/anmelden?next=${encodeURIComponent(SUCHE_ASSISTENT_PFAD)}`, label: "Spiel suchen" }; | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |

### Liste „Offene Spiele“ bzw. Spiel in der Lobby

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 21 | `src/app/app/MeineSpieleLook.tsx:195` | <Link href="/suche" className="lk-textlink" data-testid="offene-spiele-link">Offene Spiele ansehen</Link> | bleibt |
| 22 | `src/app/app/page.tsx:101` | <h3 className="text-sm font-semibold text-muted">Offene Spiele deiner Teams</h3> | bleibt |
| 23 | `src/app/app/suche/neu/page.tsx:36` | <p className="text-sm text-muted">Du legst Zeit und Dauer fest, jedes Team kann das Spiel unter „Offene Spiele“ annehmen. Lieber flexibel? Dann nutze  | bleibt |
| 24 | `src/app/lobby/offen/[entryId]/page.tsx:20` | export const metadata: Metadata = { title: "Offenes Spiel", robots: { index: false } }; | bleibt |
| 25 | `src/app/lobby/offen/[entryId]/page.tsx:42` | <h1 className="text-2xl font-bold sm:text-3xl" data-testid="open-lobby-title">{isMember ? lobby.team.name : `Offenes Spiel von ${lobby.team.name}`}</h | bleibt |
| 26 | `src/app/matchmaking/page.tsx:56` | <h2 id="open-h" className="text-xl font-bold">Offene Spiele ({searches.length})</h2> | bleibt |
| 27 | `src/app/matchmaking/page.tsx:57` | <form className="flex min-w-0 max-w-full gap-2" role="search" aria-label="Offene Spiele filtern"> | bleibt |
| 28 | `src/app/suche/page.tsx:17` | export const metadata: Metadata = { title: "Offene Spiele" }; | bleibt |
| 29 | `src/app/suche/page.tsx:33` | <ListenKopf titel="Offene Spiele anderer Teams" lead="Alles öffentlich: Wer spielt gegen wen, wer sucht einen Gegner, wer ist schon in der Lobby. Jede | bleibt |
| 30 | `src/app/suche/page.tsx:36` | <h1 className="text-2xl font-bold">Offene Spiele anderer Teams <LiveIndicator eventsUrl="/api/spiele/stream" /></h1> | bleibt |
| 31 | `src/app/teams/[slug]/page.tsx:172` | <p className="mt-1 text-sm text-muted">Tag und Zeitfenster festlegen, dann sehen alle Teams euer offenes Spiel und können antreten.</p> | bleibt |
| 32 | `src/components/GameModes.tsx:23` | <Link href="/suche" className="btn btn-ghost !py-2">Offene Spiele ansehen</Link> | bleibt |
| 33 | `src/lib/hilfe-texte.ts:65` | { id: "werSucht", bereich: "/suche", q: "Wo sehe ich, wer gerade einen Gegner sucht?", absaetze: [p("Unter „Offene Spiele“ (oben) steht die Liste alle | bleibt |
| 34 | `src/lib/hilfe-texte.ts:175` | { id: "werSucht", bereich: "/suche", q: "Where can I see who is looking for an opponent right now?", absaetze: [p("Under “Open games” (above) you find | bleibt |
| 35 | `src/lib/i18n.ts:16` | "nav.requests": "Offene Spiele", | bleibt |
| 36 | `src/lib/i18n.ts:61` | "home.viewRequests": "Offene Spiele ansehen", | bleibt |
| 37 | `src/lib/i18n.ts:64` | "home.openRequests": "Offene Spiele", | bleibt |
| 38 | `src/lib/i18n.ts:195` | "nav.requests": "Open games", | bleibt |
| 39 | `src/lib/i18n.ts:240` | "home.viewRequests": "Browse open games", | bleibt |
| 40 | `src/lib/i18n.ts:243` | "home.openRequests": "Open games", | bleibt |
| 41 | `src/lib/i18n.ts:244` | "home.noRequests": "No open games yet. Be the first to offer a game.", | bleibt |
| 42 | `src/lib/i18n.ts:245` | "home.noRequestsSuche": "No open games yet. Be the first to post a game.", | bleibt |
| 43 | `src/server/account.ts:287` | if (open.length > 0) throw new DomainError("Du bist noch für ein offenes Spiel eingetragen. Bitte melde dich zuerst ab."); | bleibt |
| 44 | `src/server/admin.ts:257` | for (const g of open) if (await hasChargeRows(tx, g.id)) throw new DomainError("Eines der Teams hat ein offenes Spiel, für das die Abbuchung begonnen  | bleibt |
| 45 | `src/server/konto-folgen.ts:58` | if (kommend) nennen("Du bist noch für ein offenes Spiel eingetragen. Bitte melde dich zuerst ab.", MEINE_SPIELE); | bleibt |

### Objekt

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 46 | `src/app/app/einstellungen/PrefsForm.tsx:10` | { titel: "Spielsuche und Anfragen", arten: ["request.accepted", "request.challenge", "player.request"] }, | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 47 | `src/app/app/page.tsx:46` | const stand = dashboardStand({ games: current.games, open: current.open, teamCount: myTeams.length, incoming: challenges.incoming.map((c) => ({ id: c. | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 48 | `src/app/app/page.tsx:118` | <StateMessage kind="empty" title="Noch keine Spiele" reason="Such einen Gegner oder nimm eine Spielsuche an." action={{ label: "Spiel suchen", href: " | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 49 | `src/app/app/suche/neu/RequestForm.tsx:56` | <ZeitHinweis startsAtId="field-startsAt" stadtId="city" dauerId="durationMin" danach={target ? "Herausfordern" : "Spielsuche erstellen"} /> | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 50 | `src/app/app/suche/neu/RequestForm.tsx:74` | <p className="mt-1 text-xs text-muted">Legt für dieselbe Uhrzeit in den Folgewochen weitere Spielsuchen an.</p> | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 51 | `src/app/app/suche/neu/RequestForm.tsx:94` | <SubmitButton pending={pending}>{target ? "Herausfordern" : "Spielsuche erstellen"}</SubmitButton> | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 52 | `src/app/app/suche/neu/SucheAssistent.tsx:155` | <Auswahlfeld p={p} name="repeatWeeks" label="Wiederholen" hint="Legt für dieselbe Uhrzeit in den Folgewochen weitere Spielsuchen an."> | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 53 | `src/app/dev/komponenten/page.tsx:39` | action={{ label: "Zur Spielsuche", href: "/suche" }} | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 54 | `src/app/dev/komponenten/page.tsx:87` | <StateMessage kind="ended" title="Die Spielsuche ist abgelaufen" reason="Der Anstoß liegt in der Vergangenheit." action={{ label: "Neue Spielsuche", h | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 55 | `src/app/suche/[id]/CancelButton.tsx:15` | if (!confirm("Spielsuche wirklich zurückziehen?")) return; | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 56 | `src/app/suche/[id]/CancelButton.tsx:19` | {pending ? "Bitte warten…" : "Spielsuche zurückziehen"} | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 57 | `src/app/suche/[id]/page.tsx:18` | export const metadata: Metadata = { title: "Spielsuche" }; | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 58 | `src/app/suche/[id]/page.tsx:43` | ? "Für diese Spielsuche wurde schon ein Gegner gefunden." | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 59 | `src/app/suche/[id]/page.tsx:45` | ? "Diese Spielsuche wurde zurückgezogen." | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 60 | `src/app/suche/[id]/page.tsx:46` | : "Diese Spielsuche ist abgelaufen."; | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 61 | `src/app/suche/[id]/page.tsx:53` | {challenge ? "Herausforderung" : request.visibility === "private" ? "Private Spielsuche (nur über Link)" : "Öffentliche Spielsuche"} | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 62 | `src/app/suche/[id]/page.tsx:108` | <p className="text-muted">Nur Captains können eine Spielsuche annehmen. Du brauchst ein eigenes Team.</p> | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 63 | `src/app/teams/[slug]/TeamManage.tsx:88` | <ActionButton action={dissolveTeamAction.bind(null, teamId)} label="Team auflösen" thenGo="/app" confirm="Team wirklich auflösen? Offene Spielsuchen e | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 64 | `src/components/Challenges.tsx:45` | <p className="text-xs text-muted">Herausforderungen sind privat: Nur das herausgeforderte Team sieht sie (in „Mein Bereich“, in der Glocke und über de | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 65 | `src/lib/hilfe-texte.ts:62` | p("**Spielsuche:** Du legst selbst ein Spiel mit festem Termin an. Andere Teams sehen es und nehmen es an. Oder du forderst ein bestimmtes Team direkt | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 66 | `src/lib/my-games.ts:120` | return { line: "Du hast gerade kein Spiel.", detail: "Such einen Gegner oder nimm eine Spielsuche an.", action: { label: "Spiel suchen", href: "/suche | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 67 | `src/lib/notification-types.ts:27` | "request.accepted": { label: "Deine Spielsuche wurde angenommen", email: true, optional: true }, | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 68 | `src/server/requests.ts:84` | if (!(await isAdmin(tx, userId, input.teamId))) throw new DomainError("Nur Captains können Spielsuchen erstellen."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 69 | `src/server/requests.ts:92` | throw new DomainError(weeks > 1 ? `Das wären mehr als ${MAX_OPEN_REQUESTS_PER_TEAM} offene Spielsuchen für dein Team.` : `Dein Team hat schon ${MAX_OP | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 70 | `src/server/requests.ts:97` | throw new DomainError(weeks > 1 ? "Dein Team hat in einer dieser Wochen schon eine Spielsuche oder ein Spiel." : "Dein Team hat um diese Zeit schon ei | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 71 | `src/server/requests.ts:222` | if (!request) throw new DomainError("Spielsuche nicht gefunden."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 72 | `src/server/requests.ts:224` | if (request.status !== "open") throw new DomainError("Diese Spielsuche ist nicht mehr offen."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 73 | `src/server/requests.ts:234` | if (!request) throw new DomainError("Spielsuche nicht gefunden."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 74 | `src/server/requests.ts:235` | if (request.status !== "open") throw new DomainError("Diese Spielsuche ist nicht mehr offen. Jemand war schneller."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 75 | `src/server/requests.ts:237` | throw new DomainError("Diese Spielsuche liegt zu nah am Anstoß und kann nicht mehr angenommen werden."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 76 | `src/server/requests.ts:240` | if (request.teamId === teamId) throw new DomainError("Du kannst deine eigene Spielsuche nicht annehmen."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 77 | `src/server/requests.ts:242` | if (!(await isAdmin(tx, userId, teamId))) throw new DomainError("Nur Captains können Spielsuchen annehmen."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 78 | `src/server/requests.ts:244` | throw new DomainError("Dein Team hat um diese Zeit schon eine Spielsuche oder ein Spiel."); | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |
| 79 | `src/server/requests.ts:280` | { type: "request.accepted", title: "Dein Gegner steht fest", body: `${awayName} hat deine Spielsuche angenommen: ${homeName} gegen ${awayName}.`, url: | „Ausschreibung“ (Vorschlag, Orchestrator bestätigt); Server-Fehlertexte und Benachrichtigung mitziehen |

### Spielart

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 80 | `src/app/halle/HalleUebersicht.tsx:9` | const ART = { teamspiel: "Teamspiel", privatspiel: "Privatspiel", turnier: "Turnier" } as const; | bleibt (Spielart, nicht die Leiste) |
| 81 | `src/components/GameModes.tsx:20` | <h3 className="font-bold">Teamspiel</h3> | bleibt (Spielart, nicht die Leiste) |
| 82 | `src/components/look/LookSpielarten.tsx:66` | <Spielart testId="mode-team" bild={<IconTeam />} zeichen="2" marke="2 Teams" titel="Teamspiel" text="Dein Team gegen ein anderes Team. Der Captain öff | bleibt (Spielart, nicht die Leiste) |
| 83 | `src/lib/spielarten-texte.ts:4` | team: { title: "Teamspiel", text: "Dein Team gegen ein anderes Team. Der Captain öffnet eine Lobby, die für alle sichtbar ist, ein anderes Team tritt  | bleibt (Spielart, nicht die Leiste) |
| 84 | `src/server/payments/cover.ts:79` | if (match.kind === "team" && payer.teamId !== target.teamId) throw new DomainError(NOT_POSSIBLE); // im Teamspiel nur aus demselben Team | bleibt (Spielart, nicht die Leiste) |

### Kommentar

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 85 | `src/app/suche/page.tsx:41` | {/* Auswahlschritt "Spiel suchen" (013 M3, Entscheid t2q): Teamspiel, Privatspiel oder Turnier, ohne neue URL. Genau eine Hauptaktion (Spiel anbieten) | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |
| 86 | `src/components/look/LookFuss.tsx:32` | [einstieg.href, assistentAn ? einstieg.label : t("footer.matchmaking")], // Spiel suchen (Schalter AN) bzw. Spiel anbieten wie bisher | „Spiel ausschreiben“ (Anlegen); bleibt „Spiel suchen“ nur dort, wo auf die Liste verwiesen wird |

### Filter der Liste

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 87 | `src/app/suche/page.tsx:91` | <option value="suche">Nur Gegnersuchen</option> | „Nur Ausschreibungen“ |

### Kommentar im Schema

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 88 | `src/db/schema.ts:156` | kind: text("kind").$type<"team" / "private" / "tournament">().notNull().default("team"), // Teamspiel, Privatspiel oder Turnierspiel (nur Teamspiele z | keine Änderung |

### Untere Leiste, links

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 89 | `src/lib/i18n.ts:19` | "nav.teamGame": "Teamspiel", | Entscheid Leiste (438): „Spiel ausschreiben“ statt „Teamspiel“, wenn der Eintrag anlegt |
| 90 | `src/lib/i18n.ts:198` | "nav.teamGame": "Team game", | Entscheid Leiste (438): „Spiel ausschreiben“ statt „Teamspiel“, wenn der Eintrag anlegt |

### Untere Leiste, Mitte

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 91 | `src/lib/i18n.ts:23` | "nav.findGame": "Spiel suchen", | Ziel auf die Liste „Offene Spiele“ (`/suche`) legen; Wort „Spiel suchen“ bleibt |
| 92 | `src/lib/i18n.ts:202` | "nav.findGame": "Find a game", | Ziel auf die Liste „Offene Spiele“ (`/suche`) legen; Wort „Spiel suchen“ bleibt |

### Leerzustand Startseite

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 93 | `src/lib/i18n.ts:65` | "home.noRequests": "Noch keine offenen Spiele. Sei die Erste, die ein Spiel anbietet.", | „… die ein Spiel ausschreibt“ |
| 94 | `src/lib/i18n.ts:66` | "home.noRequestsSuche": "Noch keine offenen Spiele. Sei die Erste, die ein Spiel ausschreibt.", | bleibt (schon „ausschreibt“) |

### sonstige

| Nr | Datei:Zeile | Text (Auszug) | Soll (Vorschlag) |
|---|---|---|---|
| 95 | `src/lib/my-games.ts:11` | export const KIND_LABEL: Record<MatchKind, string> = { team: "Teamspiele", private: "Privatspiele", tournament: "Turniere" }; | bleibt (Spielart) |

### Fundstellen außerhalb von `src/` (Tests und Doku)
- **Tests, die diesen Wortlaut pinnen (46 Dateien, mit anzupassen):** `tests/e2e/app-meine-spiele.spec.ts`, `tests/e2e/basics.spec.ts`, `tests/e2e/board.spec.ts`, `tests/e2e/community.spec.ts`, `tests/e2e/community2.spec.ts`, `tests/e2e/flows.ts`, `tests/e2e/gast-sicht-gesamt.spec.ts`, `tests/e2e/gast-sicht-routen.ts`, `tests/e2e/karte-privatsphaere.spec.ts`, `tests/e2e/look-app.spec.ts`, `tests/e2e/look-seiten.spec.ts`, `tests/e2e/matchmaking.spec.ts`, `tests/e2e/notifications.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/e2e/request.spec.ts`, `tests/e2e/suche-assistent.spec.ts`, `tests/e2e/suche-auswahl.spec.ts`, `tests/e2e/teamspiel-ablauf.spec.ts`, `tests/e2e/termin-felder.spec.ts`, `tests/e2e/ui-seiten.spec.ts`, `tests/e2e/zeitwahl-hallen.spec.ts`, `tests/integration/challenge.test.ts`, `tests/integration/matchmaking.test.ts`, `tests/integration/platzhalter-team.test.ts`, `tests/integration/privatspiel-teams.test.ts`, `tests/integration/seed-frontend.test.ts`, `tests/integration/zeitwahl-hallen.test.ts`, `tests/unit/b4-befunde.test.ts`, `tests/unit/begriffe-server.test.ts`, `tests/unit/hilfe-bereiche.test.ts`, `tests/unit/i18n.test.ts`, `tests/unit/look-start.test.ts`, `tests/unit/look-suche.test.ts`, `tests/unit/look-teamseite.test.ts`, `tests/unit/my-games.test.ts`, `tests/unit/prefs-gruppen.test.ts`, `tests/unit/seiten-stil-start-turniere.test.ts`, `tests/unit/seiten-stil-suche-einladung.test.ts`, `tests/unit/suche-assistent.test.ts`, `tests/unit/suche-einstieg.test.ts`, `tests/unit/turnier-only-wachter.test.ts`, `tests/unit/ui-button.test.ts`, `tests/unit/ui-page.test.ts`, `tests/unit/ui-state.test.ts`, `tests/unit/zeilenaktionen-ruhig.test.ts`, `tests/unit/zeitwahl-actions.test.ts`.
- Doku: `docs/design/begriffe.md` (Zeilen zu „Spielsuche“, „Lobby ↔ Spiel ↔ Suche“, die i18n-Tabellen `nav.findGame`, `footer.matchmaking`, `home.matchmaking`), `docs/ux/umbau-suche-assistent.md`, `docs/ux/umbau-suche-zusammenfuehrung.md`, `docs/ux/i18n-paket1.md`.

## 4. Offene Punkte für den Orchestrator (vor dem Bau)
1. **Objektwort:** Soll „Spielsuche“ in den sichtbaren Texten durch „Ausschreibung“ ersetzt werden (rund 30 Zeilen: Detailseite, Fehlertexte in `src/server/requests.ts`, Benachrichtigung, Einstellungen „Spielsuche und Anfragen“)? Wenn nein, bleibt nur die Handlung „Spiel ausschreiben“, und das Objekt heißt weiter „Spielsuche“.
2. **Leiste:** Name des linken Eintrags und ob er „Teamspiel“ heißt (Abschnitt 2).
3. **Englisch:** „post a game“ für das Anlegen übernehmen (Hilfe EN, `footer.matchmaking`, `home.matchmaking`).
4. Die Server-Fehlertexte (`src/server/requests.ts`) sind sichtbar und gelten als Rechts-/Produkttext nur im weiteren Sinn; Pins in `tests/integration/` ziehen mit.

## 5. Zugehörige Umsetzungen der Entscheide 5 und 12 (Fundstellen)
**Nr. 5 (Backlog 436): Haken „Halle“ erst mit eingetragenem Spielort.**
- `src/app/lobby/[id]/Steps.tsx:5-6` (Schrittnamen `STEPS`, `STEPS_AUS`), `:14` (`state = current > n ? "done" ...`), `:17` (Haken); der Schritt „Halle“ (n = 2) gilt als erledigt, sobald `current` 3 ist.
- `src/app/lobby/[id]/page.tsx:142` (`step`-Berechnung: `active ? 3`); der Spielort steht in `match.venueName` bzw. `match.venueText` (`page.tsx` um Zeile 434 bis 438, Karte „Spielort“).
- Pins: `tests/unit/` zu Steps (nach `git grep "data-state"` und `Steps`), E2E der Lobby.

**Nr. 12 (Backlog 452): Stadt-Rang und Profi-Kennzeichen bleiben für Gäste sichtbar, `GAST_SICHT_TEXT` genauer.**
- Text: `src/lib/profil-gast.ts:5` (`GAST_SICHT_TEXT`), englisch `src/lib/hilfe-texte.ts:140` (`gastSicht`), deutsch `:30` (übernimmt die Konstante).
- Übernehmen den Text: `src/app/app/einstellungen/ProfileForm.tsx:94`, `src/app/spieler/[id]/GastProfilHinweis.tsx:48`, `src/app/willkommen/GastProfilGruppe.tsx:29`, Hilfe (`werte.gast`, `src/app/hilfe/page.tsx:27`).
- Die Anzeige, die der Text benennen soll: `src/app/spieler/[id]/page.tsx:118` (Kennzeichen „Profi“), `:136-139` (Stadt-Rang); Berechnung `src/server/profiles.ts:281-286`; Kommentar zur Gäste-Sicht `profiles.ts:129`.
- Pins: `tests/unit/spieler-profil-gast.test.ts`, `tests/unit/hilfe-texte.test.ts`, `tests/unit/hilfe-bereiche.test.ts`, E2E `willkommen-onboarding.spec.ts`.
- Der Datenschutz-Satz (Text B in PR #556, `docs/recht/entwuerfe-4c.md`, NEEDS-USER) muss gleichlautend werden; Kanzlei K11 mit dem erweiterten Umfang bestätigen lassen.

## 6. Grenzen
- Gelesen und gesucht, nichts gebaut, nichts im Browser gesehen. Die Zeilenzahlen gelten für `d041da0c`; sie ändern sich mit jedem PR, maßgeblich ist die Suche.
- Die Spalte „Soll“ ist mechanisch aus der Rolle des Wortes abgeleitet; vor dem Bau prüft der Bauende jede Zeile im Zusammenhang (zum Beispiel ob ein „Spiel suchen“ als Knopf das Anlegen oder die Liste meint).
