#!/bin/sh
# Sichert die Datenbank täglich (Standard 03:30 UTC) nach /backups und löscht alte Sicherungen.
# Sofort eine Sicherung erzeugen: docker compose exec backup sh /backup-loop.sh once
set -eu

KEEP_DAYS="${KEEP_DAYS:-14}"
BACKUP_HOUR="${BACKUP_HOUR:-03}"
BACKUP_MINUTE="${BACKUP_MINUTE:-30}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
# Ablage des UNGEPACKTEN Dumps (Personendaten): im Container, nie im gespiegelten Ordner
DUMP_TMP="${DUMP_TMP:-/tmp}"
# Untergrenze für den UNGEPACKTEN Dump: schon das leere Schema ist ein Vielfaches davon
MIN_DUMP_BYTES="${MIN_DUMP_BYTES:-10000}"

# Manifest für scripts/restore-test.mjs (Zeilenzahlen, Summen, Kopf-Hash der Beweiskette; keine Personendaten). Wortgleich mit MANIFEST_SQL in scripts/lib/restore-checks.mjs (Test prüft das).
MANIFEST_SQL="$(cat <<'SQL'
select json_build_object('format', 1, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'tables', (select coalesce(json_object_agg(c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint), '{}'::json) from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'), 'migrations', (select count(*) from drizzle.__drizzle_migrations), 'ledgerSum', (select coalesce(sum(amount_cents), 0) from ledger_entries), 'evidenceCount', (select count(*) from booking_evidence), 'evidenceHead', coalesce((select hash from booking_evidence order by seq desc limit 1), ''))
SQL
)"

# Zwischendateien des laufenden Dumps: weg auch beim Abbruch per Signal (HUP, INT, TERM; "docker stop" sendet diesem Image INT); ein Manifest ohne Sicherung ebenso.
# Bei SIGKILL läuft kein trap: dann räumt der nächste Start bzw. Lauf (reste_weg).
raw="" tmp="" out="" manifest="" kind=""
aufraeumen() {
  if [ -n "$manifest" ]; then
    rm -f "$raw" "$tmp" "$manifest.part"
    [ -e "$out" ] || rm -f "$manifest"
  fi
}
# Lange Befehle laufen im Hintergrund mit wait: nur so greift ein trap SOFORT (sonst erst nach dem Befehl, bei docker stop also nie vor SIGKILL).
# Hintergrundkinder ignorieren INT, darum beendet der trap sie mit TERM.
warte() {
  kind=$!
  if wait "$kind"; then kind=""; return 0; else status=$?; kind=""; return "$status"; fi
}
beenden() {
  if [ -n "$kind" ]; then
    kill -TERM "$kind" 2>/dev/null || true
    wait "$kind" 2>/dev/null || true
  fi
  exit "$1"
}
trap aufraeumen EXIT
trap 'beenden 129' HUP
trap 'beenden 130' INT
trap 'beenden 143' TERM

# Läuft zum Zeitstempel $1 gerade ein ANDERER Lauf? (die Prozessnummer steht im Namen seines Rohdumps)
laeuft() {
  for r in "$DUMP_TMP"/.socaz-"$1"-*.sql.part; do
    [ -e "$r" ] || continue
    pid="${r##*-}"
    pid="${pid%%.*}"
    if [ "$pid" != "$$" ] && kill -0 "$pid" 2>/dev/null; then return 0; fi
  done
  return 1
}
# Reste TOTER Läufe sofort entfernen (der Offsite-Lauf würde sie mitkopieren): Zwischendateien und Manifeste ohne Sicherung. Einem parallel laufenden Lauf wird nichts weggenommen.
reste_weg() {
  for r in "$DUMP_TMP"/.socaz-*.sql.part "$BACKUP_DIR"/.socaz-*.sql.gz.part; do
    [ -e "$r" ] || continue
    pid="${r##*-}"
    pid="${pid%%.*}"
    if [ "$pid" = "$$" ] || ! kill -0 "$pid" 2>/dev/null; then rm -f "$r"; fi
  done
  for m in "$BACKUP_DIR"/socaz-*.manifest.json "$BACKUP_DIR"/socaz-*.manifest.json.part; do
    [ -e "$m" ] || continue
    zeit="${m##*/socaz-}"
    zeit="${zeit%%.*}"
    # fertiges Manifest: gehört zur Datei mit DEMSELBEN Namen (auch umbenannt, z. B. mit Punkt; auch entpackt oder custom-Format, beides prüft restore-test.mjs)
    basis="${m%.manifest.json}"
    if [ "${m%.part}" = "$m" ] && { [ -e "$basis.sql.gz" ] || [ -e "$basis.sql" ] || [ -e "$basis.dump" ]; }; then continue; fi
    laeuft "$zeit" || rm -f "$m"
  done
}

# Ein Fehlschlag hinterlässt NICHTS: keine socaz-*-Datei (der Offsite-Lauf würde sie spiegeln, die Wiederherstellung sie für die neueste halten) und kein Manifest.
abbruch() {
  echo "[backup] FEHLGESCHLAGEN: $1 (keine Sicherung gespeichert, alte Sicherungen bleiben)" >&2
  aufraeumen # in der Schleife endet das Skript nicht, der EXIT-trap griffe dort erst viel später
  return 1
}

# Jeder Schritt wird ausdrücklich geprüft: in "do_backup || ..." wirkt "set -e" nicht.
do_backup() {
  reste_weg
  stamp="$(date -u +%Y%m%d-%H%M%S)"
  raw="$DUMP_TMP/.socaz-$stamp-$$.sql.part"
  tmp="$BACKUP_DIR/.socaz-$stamp-$$.sql.gz.part"
  out="$BACKUP_DIR/socaz-$stamp.sql.gz"
  manifest="$BACKUP_DIR/socaz-$stamp.manifest.json"
  # Der leere Rohdump entsteht zuerst: an ihm erkennt ein anderer Lauf, dass dieser (samt Manifest) lebt
  # umask nur in der Subshell: der Rohdump gehört nur dem Besitzer, die fertige Sicherung bleibt für den Spiegel-Auftrag lesbar
  ( umask 077; : > "$raw" ) || { abbruch "Zwischenablage $DUMP_TMP ist nicht beschreibbar"; return 1; }
  # Manifest VOR der Sicherung: Buchungen und Beweiskette wachsen nur, nach dem Restore dürfen sie also nicht kleiner sein. Ein Fehler hier lässt die Sicherung nicht scheitern.
  psql -X -At -v ON_ERROR_STOP=1 -c "$MANIFEST_SQL" > "$manifest.part" 2>/dev/null &
  if warte; then mv "$manifest.part" "$manifest"; else rm -f "$manifest.part"; echo "[backup] Manifest fehlgeschlagen (die Sicherung selbst läuft weiter)"; fi
  # Erst in eine Datei, dann packen: in einer Pipe meldet sh nur den Status von gzip, ein gescheiterter pg_dump sähe wie eine Sicherung aus.
  ( umask 077; exec pg_dump --no-owner --clean --if-exists > "$raw" ) &
  warte || { abbruch "pg_dump ist fehlgeschlagen (Exit $?)"; return 1; }
  size="$(wc -c < "$raw" | tr -d ' ')"
  [ "$size" -ge "$MIN_DUMP_BYTES" ] || { abbruch "Dump zu klein ($size Bytes, mindestens $MIN_DUMP_BYTES)"; return 1; }
  # Schlusszeile von pg_dump (neuere Versionen schreiben danach noch eine unrestrict-Zeile, darum die letzten 20 Zeilen)
  tail -n 20 "$raw" | grep -q '^-- PostgreSQL database dump complete' || { abbruch "Dump ist unvollstaendig (Schlusszeile fehlt)"; return 1; }
  gzip -9 -c "$raw" > "$tmp" &
  warte || { abbruch "Packen ist fehlgeschlagen (Platte voll?)"; return 1; }
  gzip -t "$tmp" &
  warte || { abbruch "gepackte Datei ist beschaedigt"; return 1; }
  mv "$tmp" "$out" || { abbruch "Umbenennen ist fehlgeschlagen"; return 1; }
  rm -f "$raw"
  echo "[backup] $out ($(wc -c < "$out" | tr -d ' ') Bytes)"
  # Aufräumen NUR nach einer guten neuen Sicherung: bei Fehlschlägen wird nie etwas Altes gelöscht
  find "$BACKUP_DIR" -name 'socaz-*.sql.gz' -mtime "+$KEEP_DAYS" -delete || echo "[backup] WARNUNG: Aufraeumen alter Sicherungen fehlgeschlagen" >&2
  find "$BACKUP_DIR" -name 'socaz-*.manifest.json' -mtime "+$KEEP_DAYS" -delete || echo "[backup] WARNUNG: Aufraeumen alter Sicherungen fehlgeschlagen" >&2
}

reste_weg # beim Start: was ein hart beendeter Vorgänger liegen ließ

if [ "${1:-}" = "once" ]; then
  do_backup || exit 1
  exit 0
fi

echo "[backup] läuft täglich um $BACKUP_HOUR:$BACKUP_MINUTE UTC, behält $KEEP_DAYS Tage"
while true; do
  now_h="$(date -u +%H)"
  now_m="$(date -u +%M)"
  if [ "$now_h" = "$BACKUP_HOUR" ] && [ "$now_m" = "$BACKUP_MINUTE" ]; then
    do_backup || echo "[backup] naechster Versuch morgen"
    sleep 60 &
    warte || true
  fi
  sleep 20 &
  warte || true
done
