ALTER TABLE "public"."users" DROP CONSTRAINT "users_role",
  ADD CONSTRAINT "users_role" CHECK (
    "role" IN ('dispatcher', 'admin') OR
    ("role" = 'customer' AND "name" IS NOT NULL AND btrim("name") <> '')
  );
--> statement-breakpoint
-- На размещённой БД только серверу COB разрешена правка каталога.
-- Политики для anon/authenticated и полномочия на DELETE не добавляем.
DO $catalog$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'cob_runtime') THEN
    GRANT INSERT (id, name, unit, inside, inside_unit, price_kop, weight_g, volume_cm3, image, position, available)
      ON public.products TO cob_runtime;
    GRANT UPDATE (name, unit, inside, inside_unit, price_kop, weight_g, volume_cm3, available)
      ON public.products TO cob_runtime;
    CREATE POLICY cob_catalog_add ON public.products FOR INSERT TO cob_runtime
      WITH CHECK (image = '/products/parcel.svg' AND weight_g <= 4000000 AND volume_cm3 <= 16000000);
    CREATE POLICY cob_catalog_edit ON public.products FOR UPDATE TO cob_runtime
      USING (true) WITH CHECK (weight_g <= 4000000 AND volume_cm3 <= 16000000);
  END IF;
END
$catalog$;

--> statement-breakpoint
CREATE TABLE public.delivery_tariffs (
  direction_id text PRIMARY KEY REFERENCES public.directions(id) ON DELETE CASCADE,
  distance_km integer NOT NULL,
  fuel_price_kop integer NOT NULL,
  consumption_centi_l integer NOT NULL,
  revision integer NOT NULL,
  enabled boolean NOT NULL,
  CONSTRAINT delivery_tariffs_values CHECK (
    distance_km BETWEEN 1 AND 50000 AND fuel_price_kop BETWEEN 1 AND 1000000
    AND consumption_centi_l BETWEEN 1 AND 50000 AND revision > 0
  )
);
--> statement-breakpoint
CREATE TABLE public.order_tariffs (
  order_id text PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  distance_km integer NOT NULL,
  fuel_price_kop integer NOT NULL,
  consumption_centi_l integer NOT NULL,
  fuel_kop bigint NOT NULL,
  CONSTRAINT order_tariffs_values CHECK (
    distance_km BETWEEN 1 AND 50000 AND fuel_price_kop BETWEEN 1 AND 1000000
    AND consumption_centi_l BETWEEN 1 AND 50000 AND fuel_kop BETWEEN 0 AND 9007199254740991
  )
);
--> statement-breakpoint
ALTER TABLE public.delivery_tariffs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.order_tariffs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.delivery_tariffs, public.order_tariffs FROM PUBLIC;
--> statement-breakpoint
DO $pricing$
DECLARE
  role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','cob_runtime') LOOP
    EXECUTE format('REVOKE ALL ON public.delivery_tariffs, public.order_tariffs FROM %I', role_name);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cob_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON public.delivery_tariffs TO cob_runtime;
    GRANT SELECT, INSERT ON public.order_tariffs TO cob_runtime;
    CREATE POLICY tariff_read ON public.delivery_tariffs FOR SELECT TO cob_runtime USING (true);
    CREATE POLICY tariff_insert ON public.delivery_tariffs FOR INSERT TO cob_runtime WITH CHECK (true);
    CREATE POLICY tariff_update ON public.delivery_tariffs FOR UPDATE TO cob_runtime USING (true) WITH CHECK (true);
    CREATE POLICY order_tariff_read ON public.order_tariffs FOR SELECT TO cob_runtime USING (true);
    CREATE POLICY order_tariff_insert ON public.order_tariffs FOR INSERT TO cob_runtime WITH CHECK (true);
  END IF;
END
$pricing$;

--> statement-breakpoint
CREATE TABLE public.ai_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'openrouter' CHECK (provider IN ('openrouter', 'openai')),
  text_model text CHECK (text_model ~ '^[a-zA-Z0-9][a-zA-Z0-9._/:-]{0,199}$'),
  vision_model text CHECK (vision_model ~ '^[a-zA-Z0-9][a-zA-Z0-9._/:-]{0,199}$'),
  enabled boolean NOT NULL DEFAULT false CHECK (NOT enabled OR text_model IS NOT NULL OR vision_model IS NOT NULL),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
--> statement-breakpoint
ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.ai_settings FROM PUBLIC;
--> statement-breakpoint
DO $settings$
BEGIN
  IF to_regrole('anon') IS NOT NULL THEN REVOKE ALL ON public.ai_settings FROM anon; END IF;
  IF to_regrole('authenticated') IS NOT NULL THEN REVOKE ALL ON public.ai_settings FROM authenticated; END IF;
  IF to_regrole('cob_runtime') IS NOT NULL THEN
    GRANT SELECT, UPDATE ON public.ai_settings TO cob_runtime;
    CREATE POLICY ai_read ON public.ai_settings FOR SELECT TO cob_runtime USING (id = 1);
    CREATE POLICY ai_update ON public.ai_settings FOR UPDATE TO cob_runtime USING (id = 1) WITH CHECK (id = 1);
  END IF;
END
$settings$;
--> statement-breakpoint
INSERT INTO public.ai_settings DEFAULT VALUES;
