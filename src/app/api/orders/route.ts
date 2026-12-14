import { auth } from "@/auth";
import { book } from "@/server/orders/confirm";
import { OrderError } from "@/server/orders/error";
import { readBody, respond } from "@/server/orders/http";

export async function POST(request: Request) {
  return respond(async () => {
    const user = (await auth())?.user;
    if (!user) throw new OrderError(401, { code: "UNAUTHORIZED", message: "Войдите для подтверждения заявки." });
    if (user.role !== "customer") {
      throw new OrderError(403, { code: "FORBIDDEN", message: "Оформить заявку может только заказчик." });
    }
    return book(await readBody(request, "orders"), user.id);
  });
}
