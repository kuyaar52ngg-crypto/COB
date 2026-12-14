import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { sameOrigin } from "@/server/access";

async function handle(request: NextRequest) {
  if (request.method === "POST") {
    if (!sameOrigin(request)) return new Response(null, { status: 403 });
    const size = Number(request.headers.get("content-length") ?? Infinity);
    if (!Number.isSafeInteger(size) || size > 16384) return new Response(null, { status: 413 });
  }
  const response = await (request.method === "POST" ? handlers.POST(request) : handlers.GET(request));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export { handle as GET, handle as POST };
