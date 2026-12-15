import { formRequest } from "@/server/access";
import { prepareAdminDraft } from "@/server/admin-agent";
import { proposeInput } from "@/server/admin-agent/schema";

export const runtime = "nodejs";

export function POST(request: Request) {
  return formRequest("admin", request, proposeInput, (input, id) => prepareAdminDraft(id, input, request.signal));
}
