import { estimateCargo } from "@/server/cargo/estimate";
import { respond } from "@/server/orders/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return respond(async () => ({ data: await estimateCargo(request) }));
}
