import { formRequest } from "@/server/access";
import { confirmAdminDraft } from "@/server/admin-agent";
import { confirmInput } from "@/server/admin-agent/schema";

export const runtime = "nodejs";

export function POST(request: Request) {
  return formRequest("admin", request, confirmInput, (input, id) => confirmAdminDraft(id, input.token));
}
