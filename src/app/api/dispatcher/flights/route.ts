import { flightQuery, flightSchema } from "@/components/dispatcher/validation";
import { dispatcherRequest } from "@/server/access";
import { listFlights } from "@/server/dispatcher/queries";
import { createFlight } from "@/server/dispatcher/schedule";

export function GET(request: Request) {
  return dispatcherRequest(request, flightQuery, listFlights);
}

export function POST(request: Request) {
  return dispatcherRequest(request, flightSchema, createFlight);
}
