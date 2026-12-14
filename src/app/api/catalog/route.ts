import { getCatalog } from "@/server/orders";
import { limit, respond } from "@/server/orders/http";

export async function GET(request: Request) {
  return respond(async () => {
    await limit(request, "catalog");
    return { data: await getCatalog() };
  });
}
