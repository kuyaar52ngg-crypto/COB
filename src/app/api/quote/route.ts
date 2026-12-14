import { quoteCart } from "@/server/orders";
import { readBody, respond } from "@/server/orders/http";

export async function POST(request: Request) {
  return respond(async () => ({ data: await quoteCart(await readBody(request, "quote")) }));
}
