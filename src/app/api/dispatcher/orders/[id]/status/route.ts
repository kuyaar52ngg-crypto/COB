import { z } from "zod";
import { dispatcherRequest } from "@/server/access";
import { advance } from "@/server/tracking";

const form = z.strictObject({ status: z.enum(["in_transit", "delivered"]) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return dispatcherRequest(request, form, ({ status }) => advance(id, status));
}
