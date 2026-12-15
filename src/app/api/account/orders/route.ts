import { z } from "zod";
import { formRequest } from "@/server/access";
import { listOwnedTracking } from "@/server/tracking";

export function GET(request: Request) {
  return formRequest("customer", request, z.strictObject({}), (_, ownerId) => listOwnedTracking(ownerId));
}
