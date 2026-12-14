import { z } from "zod";
import { dispatcherRequest } from "@/server/access";
import { cancelOrder } from "@/server/dispatcher/cancel";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return dispatcherRequest(request, z.strictObject({}), () => cancelOrder(id));
}
