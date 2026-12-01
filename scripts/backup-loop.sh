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

# Zwischendateien des laufenden Dumps: weg auch beim Abbruch per Signal (HUP, INT, TERM); ein Manifest ohne Sicherung ebenso. Bei SIGKILL (auch nach Ablauf der Frist beim Container-Stopp) läuft kein trap: Reste entfernt dann der nächste Lauf.
raw="" tmp="" out="" manifest=""
aufraeumen() {
  if [ -n "$manifest" ]; then
    rm -f "$raw" "$tmp" "$manifest.part"
    [ -e "$out" ] || rm -f "$manifest"
  fi
}
trap aufraeumen EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Ein Fehlschlag hinterlässt NICHTS: keine socaz-*-Datei (der Offsite-Lauf würde sie spiegeln, die Wiederherstellung sie für die neueste halten) und kein Manifest.
abbruch() {
  echo "[backup] FEHLGESCHLAGEN: $1 (keine Sicherung gespeichert, alte Sicherungen bleiben)" >&2
  aufraeumen # in der Schleife endet das Skript nicht, der EXIT-trap griffe dort erst viel später
  return 1
}

# Jeder Schritt wird ausdrücklich geprüft: in "do_backup || ..." wirkt "set -e" nicht.
do_backup() {
  stamp="$(date -u +%Y%m%d-%H%M%S)"
  raw="$DUMP_TMP/.socaz-$stamp-$$.sql.part"
  tmp="$BACKUP_DIR/.socaz-$stamp-$$.sql.gz.part"
  out="$BACKUP_DIR/socaz-$stamp.sql.gz"
  manifest="$BACKUP_DIR/socaz-$stamp.manifest.json"
  # Reste eines hart abgebrochenen Laufs (älter als 2 Stunden; ein gerade laufender Dump bleibt)
  find "$BACKUP_DIR" -maxdepth 1 \( -name '.socaz-*.part' -o -name 'socaz-*.manifest.json.part' \) -mmin +120 -delete
  find "$DUMP_TMP" -maxdepth 1 -name '.socaz-*.sql.part' -mmin +120 -delete
  # Manifest VOR der Sicherung: Buchungen und Beweiskette wachsen nur, nach dem Restore dürfen sie also nicht kleiner sein. Ein Fehler hier lässt die Sicherung nicht scheitern.
  if psql -X -At -v ON_ERROR_STOP=1 -c "$MANIFEST_SQL" > "$manifest.part" 2>/dev/null; then mv "$manifest.part" "$manifest"; else rm -f "$manifest.part"; echo "[backup] Manifest fehlgeschlagen (die Sicherung selbst läuft weiter)"; fi
  # Erst in eine Datei, dann packen: in einer Pipe meldet sh nur den Status von gzip, ein gescheiterter pg_dump sähe wie eine Sicherung aus.
  # umask nur in der Subshell: der Rohdump gehört nur dem Besitzer, die fertige Sicherung bleibt für den Spiegel-Auftrag lesbar
  ( umask 077; exec pg_dump --no-owner --clean --if-exists > "$raw" ) || { abbruch "pg_dump ist fehlgeschlagen (Exit $?)"; return 1; }
  size="$(wc -c < "$raw" | tr -d ' ')"
  [ "$size" -ge "$MIN_DUMP_BYTES" ] || { abbruch "Dump zu klein ($size Bytes, mindestens $MIN_DUMP_BYTES)"; return 1; }
  # Schlusszeile von pg_dump (neuere Versionen schreiben danach noch eine unrestrict-Zeile, darum die letzten 20 Zeilen)
  tail -n 20 "$raw" | grep -q '^-- PostgreSQL database dump complete' || { abbruch "Dump ist unvollstaendig (Schlusszeile fehlt)"; return 1; }
  gzip -9 -c "$raw" > "$tmp" || { abbruch "Packen ist fehlgeschlagen (Platte voll?)"; return 1; }
  gzip -t "$tmp" || { abbruch "gepackte Datei ist beschaedigt"; return 1; }
  mv "$tmp" "$out" || { abbruch "Umbenennen ist fehlgeschlagen"; return 1; }
  rm -f "$raw"
  echo "[backup] $out ($(wc -c < "$out" | tr -d ' ') Bytes)"
  # Aufräumen NUR nach einer guten neuen Sicherung: bei Fehlschlägen wird nie etwas Altes gelöscht
  find "$BACKUP_DIR" -name 'socaz-*.sql.gz' -mtime "+$KEEP_DAYS" -delete || echo "[backup] WARNUNG: Aufraeumen alter Sicherungen fehlgeschlagen" >&2
  find "$BACKUP_DIR" -name 'socaz-*.manifest.json' -mtime "+$KEEP_DAYS" -delete || echo "[backup] WARNUNG: Aufraeumen alter Sicherungen fehlgeschlagen" >&2
}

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
    sleep 60
  fi
  sleep 20
done
