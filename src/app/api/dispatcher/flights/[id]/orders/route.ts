import { dispatcherRequest } from "@/server/access";
import { listOrders } from "@/server/dispatcher/queries";
import { pageQuery } from "@/components/dispatcher/validation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return dispatcherRequest(request, pageQuery, input => listOrders(id, input));
}
