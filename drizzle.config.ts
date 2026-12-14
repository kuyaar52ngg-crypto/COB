import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/db/schema.ts", "./src/server/pricing/schema.ts", "./src/server/ai/schema.ts"],
  out: "./drizzle",
});
