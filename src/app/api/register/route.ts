import { registrationSchema } from "@/components/account/validation";
import { formRequest } from "@/server/access";
import { registerCustomer } from "@/server/account";

export function POST(request: Request) {
  return formRequest("public", request, registrationSchema, registerCustomer);
}
