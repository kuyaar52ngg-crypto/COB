import { z } from "zod";
import { formRequest } from "@/server/access";
import { cancelOrder } from "@/server/dispatcher/cancel";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return formRequest("customer", request, z.strictObject({}), (_, ownerId) => cancelOrder(id, ownerId));
}
