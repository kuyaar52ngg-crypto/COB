import { z } from "zod";
import { formRequest } from "@/server/access";
import { checkRateLimit } from "@/server/limits";
import { track } from "@/server/tracking";

const form = z.strictObject({ token: z.string().length(128) });

export async function POST(request: Request) {
  return formRequest("public", request, z.unknown(), async body => {
    const source = process.env.VERCEL === "1" && request.headers.get("x-vercel-forwarded-for");
    if (!await checkRateLimit("track", source || "local", 90, 60_000)) {
      return { ok: false, error: { code: "RATE_LIMIT", message: "Слишком много запросов. Повторите через минуту." } };
    }
    return track(form.safeParse(body).data?.token);
  });
}
