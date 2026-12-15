CREATE TABLE public."ai_provider_credentials" (
	"provider" text PRIMARY KEY NOT NULL,
	"sealed" text,
	CONSTRAINT "ai_provider_credentials_provider" CHECK ("ai_provider_credentials"."provider" IN ('openrouter', 'openai')),
	CONSTRAINT "ai_provider_credentials_envelope" CHECK (octet_length("ai_provider_credentials"."sealed") <= 726 AND "ai_provider_credentials"."sealed" ~ '^v1[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]{22,}$')
);
--> statement-breakpoint
ALTER TABLE public."ai_provider_credentials" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.ai_provider_credentials FROM PUBLIC;
--> statement-breakpoint
DO $vault$
DECLARE
  role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles
    WHERE rolname IN ('anon', 'authenticated', 'service_role', 'cob_runtime') LOOP
    EXECUTE format('REVOKE ALL ON public.ai_provider_credentials FROM %I', role_name);
  END LOOP;
  IF to_regrole('cob_runtime') IS NOT NULL THEN
    GRANT SELECT (provider, sealed), UPDATE (sealed) ON public.ai_provider_credentials TO cob_runtime;
    CREATE POLICY ai_credential_read ON public.ai_provider_credentials FOR SELECT TO cob_runtime USING (true);
    CREATE POLICY ai_credential_update ON public.ai_provider_credentials FOR UPDATE TO cob_runtime
      USING (true) WITH CHECK (true);
  END IF;
END
$vault$;
--> statement-breakpoint
INSERT INTO public.ai_provider_credentials (provider) VALUES ('openrouter'), ('openai');
--> statement-breakpoint
-- Never enable old env-based selections merely because a vault is provisioned.
UPDATE public.ai_settings SET enabled = false, revision = revision + 1 WHERE enabled;
