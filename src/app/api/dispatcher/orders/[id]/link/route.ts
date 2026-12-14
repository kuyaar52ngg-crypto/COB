import { z } from "zod";
import { dispatcherRequest } from "@/server/access";
import { checkRateLimit } from "@/server/limits";
import { replaceLink } from "@/server/tracking";

const form = z.strictObject({
  contact: z.string().trim().min(1).max(254),
  version: z.string().regex(/^[a-f0-9]{64}$/),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return dispatcherRequest(request, form, async ({ contact, version }) => {
    if (!await checkRateLimit("replace-link", id, 8, 300_000)) {
      return { ok: false, error: { code: "RATE_LIMIT", message: "Слишком много попыток. Повторите через 5 минут." } };
    }
    return replaceLink(id, contact, version);
  });
}
