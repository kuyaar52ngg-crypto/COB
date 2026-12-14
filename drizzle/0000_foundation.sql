CREATE TABLE "directions" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"district" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "directions_location" CHECK ("directions"."lat" BETWEEN -90 AND 90 AND "directions"."lng" BETWEEN -180 AND 180),
	CONSTRAINT "directions_names" CHECK (btrim("directions"."name") <> '' AND btrim("directions"."district") <> '')
);
--> statement-breakpoint
CREATE TABLE "flights" (
	"id" text PRIMARY KEY NOT NULL,
	"direction_id" text NOT NULL,
	"departure_at" timestamp with time zone NOT NULL,
	"local_date" date NOT NULL,
	"week_start" date NOT NULL,
	"open" boolean DEFAULT true NOT NULL,
	"remaining_g" integer DEFAULT 4000000 NOT NULL,
	"remaining_cm3" integer DEFAULT 16000000 NOT NULL,
	CONSTRAINT "flights_calendar" CHECK (
    "flights"."local_date" = ("flights"."departure_at" AT TIME ZONE 'Asia/Yakutsk')::date
    AND "flights"."week_start" = date_trunc('week', "flights"."local_date"::timestamp)::date
  ),
	CONSTRAINT "flights_capacity" CHECK (
    "flights"."remaining_g" BETWEEN 0 AND 4000000 AND "flights"."remaining_cm3" BETWEEN 0 AND 16000000
  )
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"kind" text NOT NULL,
	"product_id" text,
	"quantity" integer NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"inside" integer NOT NULL,
	"inside_unit" text NOT NULL,
	"price_kop" bigint NOT NULL,
	"weight_g" integer NOT NULL,
	"volume_cm3" integer NOT NULL,
	CONSTRAINT "order_items_dimensions" CHECK (
    "order_items"."weight_g" > 0 AND "order_items"."volume_cm3" > 0 AND "order_items"."quantity" > 0 AND "order_items"."inside" > 0
  ),
	CONSTRAINT "order_items_origin" CHECK (
    ("order_items"."kind" = 'product' AND "order_items"."product_id" IS NOT NULL AND "order_items"."price_kop" BETWEEN 1 AND 9007199254740991)
    OR ("order_items"."kind" = 'custom' AND "order_items"."product_id" IS NULL AND "order_items"."price_kop" = 0)
  )
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"flight_id" text NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"name" text NOT NULL,
	"contact_kind" text NOT NULL,
	"contact" text NOT NULL,
	"weight_g" integer NOT NULL,
	"volume_cm3" integer NOT NULL,
	"goods_kop" bigint NOT NULL,
	"by_weight_kop" bigint NOT NULL,
	"by_volume_kop" bigint NOT NULL,
	"shipping_kop" bigint NOT NULL,
	"total_kop" bigint NOT NULL,
	"key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"tracking_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_key_unique" UNIQUE("key"),
	CONSTRAINT "orders_tracking_hash_unique" UNIQUE("tracking_hash"),
	CONSTRAINT "orders_status" CHECK ("orders"."status" IN ('confirmed', 'in_transit', 'delivered', 'cancelled')),
	CONSTRAINT "orders_contact_kind" CHECK ("orders"."contact_kind" IN ('phone', 'telegram', 'email')),
	CONSTRAINT "orders_sizes" CHECK (
    "orders"."weight_g" BETWEEN 1 AND 4000000 AND "orders"."volume_cm3" BETWEEN 1 AND 16000000
  ),
	CONSTRAINT "orders_amounts" CHECK (
    "orders"."goods_kop" >= 0 AND "orders"."by_weight_kop" >= 0 AND "orders"."by_volume_kop" >= 0
    AND "orders"."shipping_kop" = greatest("orders"."by_weight_kop", "orders"."by_volume_kop")
    AND "orders"."total_kop" = "orders"."goods_kop" + "orders"."shipping_kop"
    AND "orders"."total_kop" BETWEEN 0 AND 9007199254740991
  )
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"inside" integer NOT NULL,
	"inside_unit" text NOT NULL,
	"price_kop" bigint NOT NULL,
	"weight_g" integer NOT NULL,
	"volume_cm3" integer NOT NULL,
	"image" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	CONSTRAINT "products_values" CHECK (
    "products"."price_kop" BETWEEN 1 AND 9007199254740991 AND "products"."inside" > 0
    AND "products"."weight_g" > 0 AND "products"."volume_cm3" > 0
  )
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key_hash" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limits_hits" CHECK ("rate_limits"."hits" > 0)
);
--> statement-breakpoint
CREATE TABLE "status_events" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"status" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "status_events_status" CHECK ("status_events"."status" IN ('confirmed', 'in_transit', 'delivered', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"login" text NOT NULL,
	"role" text DEFAULT 'dispatcher' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"password_hash" text NOT NULL,
	CONSTRAINT "users_login_unique" UNIQUE("login"),
	CONSTRAINT "users_login" CHECK ("users"."login" <> '' AND "users"."login" = lower(btrim("users"."login"))),
	CONSTRAINT "users_role" CHECK ("users"."role" = 'dispatcher')
);
--> statement-breakpoint
ALTER TABLE "flights" ADD CONSTRAINT "flights_direction_id_directions_id_fk" FOREIGN KEY ("direction_id") REFERENCES "public"."directions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_flight_id_flights_id_fk" FOREIGN KEY ("flight_id") REFERENCES "public"."flights"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_events" ADD CONSTRAINT "status_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "directions_name_unique" ON "directions" USING btree (replace(lower(btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))), 'ё', 'е'));--> statement-breakpoint
CREATE UNIQUE INDEX "flights_date_unique" ON "flights" USING btree ("direction_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "flights_week_unique" ON "flights" USING btree ("direction_id","week_start");--> statement-breakpoint
CREATE INDEX "flights_schedule_idx" ON "flights" USING btree ("direction_id","departure_at") WHERE "flights"."open";--> statement-breakpoint
CREATE INDEX "flights_departure_idx" ON "flights" USING btree ("departure_at");--> statement-breakpoint
CREATE INDEX "flights_date_idx" ON "flights" USING btree ("local_date");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "orders_flight_idx" ON "orders" USING btree ("flight_id","created_at","id");--> statement-breakpoint
CREATE INDEX "rate_limits_expiry_idx" ON "rate_limits" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "status_events_once" ON "status_events" USING btree ("order_id","status");--> statement-breakpoint
CREATE INDEX "status_events_history_idx" ON "status_events" USING btree ("order_id","at");
--> statement-breakpoint
CREATE FUNCTION protect_status_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Изменять историю статусов нельзя' USING ERRCODE = '23514';
END
$$;
--> statement-breakpoint
CREATE TRIGGER status_events_append_only
  BEFORE UPDATE OR DELETE ON status_events
  FOR EACH ROW EXECUTE FUNCTION protect_status_events();
