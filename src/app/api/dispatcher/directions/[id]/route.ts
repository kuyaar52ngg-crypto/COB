import { dispatcherRequest } from "@/server/access";
import { visibilitySchema } from "@/components/dispatcher/validation";
import { setVisibility } from "@/server/dispatcher/schedule";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return dispatcherRequest(request, visibilitySchema, input => setVisibility(id, input.active));
}
