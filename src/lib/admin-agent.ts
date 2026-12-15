import type { units } from "@/components/admin/product-schema";

export const ADMIN_AGENT_PROMPT_LIMIT = 1200;

export type ProductUnit = typeof units[number];

export type AdminAgentFlightFields = {
  directionId: string;
  date: string;
  time: string;
};

/** RUB, kg and m³ per sales package. Decimal values are canonical strings. */
export type AdminAgentProductFields = {
  name: string;
  price: string;
  weight: string;
  volume: string;
  unit: ProductUnit;
  inside: string;
  insideUnit: ProductUnit;
  available: boolean;
};

type TimedDraft = { token: string; expiresAt: string };
export type AdminAgentDraft = TimedDraft & (
  | { action: "createFlight"; direction: { id: string; name: string; district: string }; date: string; time: string }
  | ({ action: "createProduct" } & AdminAgentProductFields)
);

export type AdminAgentDraftResponse =
  | { kind: "question"; message: string; missing: string[] }
  | { kind: "draft"; draft: AdminAgentDraft };

export type AdminAgentMutation =
  | { action: "createFlight"; id: string; directionId: string; departureAt: string }
  | { action: "createProduct"; id: string; name: string; available: boolean };
