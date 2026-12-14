import { answer } from "@/server/staff/answer";
import { respond } from "@/server/orders/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return respond(async () => ({ data: await answer(request) }));
}
