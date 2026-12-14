import { z } from "zod";
import { editProduct, newProduct } from "@/components/admin/product-schema";
import { formRequest } from "@/server/access";
import { addProduct, adminProducts, updateProduct } from "@/server/admin/catalog";

export function GET(request: Request) {
  return formRequest("admin", request, z.strictObject({}), async () => ({ ok: true, data: await adminProducts() }));
}

export function POST(request: Request) {
  return formRequest("admin", request, newProduct, addProduct);
}

export function PATCH(request: Request) {
  return formRequest("admin", request, editProduct, updateProduct);
}
