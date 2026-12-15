import { expect, it } from "vitest";
import { connect } from "@/db/client";
import { migrateDatabase } from "@/db/migrate";
import { sealCredential } from "@/server/ai/vault";
import { temporaryPostgres } from "../../../scripts/postgres";

it("миграция закрывает Data API и даёт cob_runtime только чтение и замену шифртекста", async () => {
  const cluster = await temporaryPostgres();
  const db = connect(cluster.url);
  try {
    // Supabase installs these roles before running application migrations.
    await db.$client.query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE cob_runtime");
    await db.$client.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role");
    await migrateDatabase(db);
    const client = await db.$client.connect();
    try {
      for (const role of ["anon", "authenticated", "service_role"]) {
        await client.query("SET ROLE " + role);
        await expect(client.query("SELECT provider, sealed FROM public.ai_provider_credentials")).rejects.toMatchObject({ code: "42501" });
        await expect(client.query("UPDATE public.ai_provider_credentials SET sealed = NULL")).rejects.toMatchObject({ code: "42501" });
        await client.query("RESET ROLE");
      }
      await client.query("SET ROLE cob_runtime");
      const slots = await client.query("SELECT provider, sealed FROM public.ai_provider_credentials ORDER BY provider");
      expect(slots.rows).toEqual([{ provider: "openai", sealed: null }, { provider: "openrouter", sealed: null }]);
      const sealed = sealCredential("openai", "fixture-role-valid-credential");
      expect((await client.query("UPDATE public.ai_provider_credentials SET sealed = $2 WHERE provider = $1 RETURNING provider",
        ["openai", sealed])).rowCount).toBe(1);
      expect((await client.query("SELECT sealed FROM public.ai_provider_credentials WHERE provider = $1", ["openai"])).rows)
        .toEqual([{ sealed }]);
      await expect(client.query("UPDATE public.ai_provider_credentials SET provider = provider")).rejects.toMatchObject({ code: "42501" });
      await expect(client.query("DELETE FROM public.ai_provider_credentials")).rejects.toMatchObject({ code: "42501" });
      await expect(client.query("INSERT INTO public.ai_provider_credentials VALUES ('openai', NULL)")).rejects.toMatchObject({ code: "42501" });
      await client.query("RESET ROLE");
      expect((await client.query("SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_provider_credentials'::regclass")).rows)
        .toEqual([{ relrowsecurity: true }]);
    } finally {
      await client.query("RESET ROLE");
      client.release();
    }
  } finally {
    await db.$client.end();
    await cluster.stop();
  }
}, 60_000);
