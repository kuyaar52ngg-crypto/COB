import { formRequest } from "@/server/access";
import { tariffSchema } from "@/lib/pricing";
import { saveTariff } from "@/server/pricing/settings";

export function POST(request: Request) {
  return formRequest("admin", request, tariffSchema, saveTariff);
}
