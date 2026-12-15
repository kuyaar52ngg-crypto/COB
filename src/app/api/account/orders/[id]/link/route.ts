import { z } from "zod";
import { formRequest } from "@/server/access";
import { shareOwned } from "@/server/tracking";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return formRequest("customer", request, z.strictObject({}), (_, ownerId) => shareOwned(id, ownerId));
}
