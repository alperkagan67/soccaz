CREATE TABLE "venue_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_closures_range_chk" CHECK ("venue_closures"."ends_at" > "venue_closures"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "venue_opening_hours" (
	"venue_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"opens_min" smallint NOT NULL,
	"closes_min" smallint NOT NULL,
	CONSTRAINT "venue_opening_hours_venue_id_weekday_pk" PRIMARY KEY("venue_id","weekday"),
	CONSTRAINT "venue_opening_hours_weekday_chk" CHECK ("venue_opening_hours"."weekday" between 1 and 7),
	CONSTRAINT "venue_opening_hours_range_chk" CHECK ("venue_opening_hours"."opens_min" >= 0 and "venue_opening_hours"."closes_min" <= 1440 and "venue_opening_hours"."opens_min" < "venue_opening_hours"."closes_min")
);
--> statement-breakpoint
ALTER TABLE "venue_closures" ADD CONSTRAINT "venue_closures_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_opening_hours" ADD CONSTRAINT "venue_opening_hours_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "venue_closures_venue_idx" ON "venue_closures" USING btree ("venue_id","ends_at");