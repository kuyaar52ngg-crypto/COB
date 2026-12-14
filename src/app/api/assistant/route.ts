import { answerAssistant } from "@/server/assistant/handler";
import { respond } from "@/server/orders/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return respond(async () => ({ data: await answerAssistant(request) }));
}
