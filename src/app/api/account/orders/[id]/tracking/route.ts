import { z } from "zod";
import { formRequest } from "@/server/access";
import { trackOwned } from "@/server/tracking";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return formRequest("customer", request, z.strictObject({}), (_, ownerId) => trackOwned(id, ownerId));
}
