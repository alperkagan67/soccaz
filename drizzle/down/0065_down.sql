-- Rueckfall zu 0065_profil_gaeste: erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt).
-- Hat schon jemand sein Profil fuer Gaeste sichtbar gemacht (profile_guest_visible = true), bricht der Rueckfall AB (nichts wird geaendert): diese Wahl ginge verloren, das Profil wuerde fuer Gaeste anders behandelt als gewaehlt.
-- Vorher bewusst klaeren. Zweimal hintereinander ausfuehrbar. Die Zeitpunkte der Wahl (profile_guest_decided_at) gehen beim Rueckfall verloren, das ist unkritisch (nur ein Hinweis-Zustand).
-- Danach von Hand: den Eintrag "0065_profil_gaeste" aus drizzle.__drizzle_migrations entfernen.
DO $$
DECLARE
  n bigint := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'profile_guest_visible') THEN
    EXECUTE 'select count(*) from public.users where profile_guest_visible' INTO n;
  END IF;
  IF n > 0 THEN
    RAISE EXCEPTION 'Rueckfall 0065 abgebrochen: % Profile sind fuer Gaeste sichtbar gewaehlt', n;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_guest_visible_needs_public";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "profile_guest_decided_at";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "profile_guest_visible";
