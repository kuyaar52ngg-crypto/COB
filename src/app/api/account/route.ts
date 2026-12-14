import { profileSchema } from "@/components/account/validation";
import { formRequest } from "@/server/access";
import { updateProfile } from "@/server/account";

export function PATCH(request: Request) {
  return formRequest("customer", request, profileSchema, updateProfile);
}
