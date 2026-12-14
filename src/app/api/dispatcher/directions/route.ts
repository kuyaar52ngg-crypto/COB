import { z } from "zod";
import { directionSchema } from "@/components/dispatcher/validation";
import { dispatcherRequest } from "@/server/access";
import { listDirections } from "@/server/dispatcher/queries";
import { createDirection } from "@/server/dispatcher/schedule";

export function GET(request: Request) {
  return dispatcherRequest(request, z.strictObject({}), listDirections);
}

export function POST(request: Request) {
  return dispatcherRequest(request, directionSchema, createDirection);
}
