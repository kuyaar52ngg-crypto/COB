export type Direction = {
  id: string;
  name: string;
  district: string;
  lat: number;
  lng: number;
  active: boolean;
};

export type Product = {
  id: string;
  name: string;
  unit: string;
  inside: number;
  insideUnit: string;
  priceKop: number;
  weightG: number;
  volumeCm3: number;
  image: string;
};

export type Flight = {
  id: string;
  directionId: string;
  departureAt: string;
  remainingG: number;
  remainingCm3: number;
};

export type Catalog = { products: Product[]; directions: Direction[]; flights: Flight[] };

export type CargoEstimate = { volumeCm3: number; expiresAt: number; proof: string };
export type Cargo = {
  kind: "custom"; name: string; quantity: number; weightKg: string;
  estimate?: CargoEstimate;
  /** Только старые снимки. Сервер не принимает этот объём за расчётный. */
  volumeM3?: string;
};

export type Item =
  | { kind: "product"; productId: string; quantity: number }
  | Cargo;

export type Cart = { directionId: string; items: Item[] };

export type Totals = {
  weightG: number;
  volumeCm3: number;
  goodsKop: number;
  byWeightKop: number;
  byVolumeKop: number;
  shippingKop: number;
  totalKop: number;
};

export type Quote = {
  tariff?: import("./pricing").TariffSnapshot;
  totals: Totals;
  flight: Flight | null;
  reason: "NO_FLIGHTS" | "NO_SPACE" | "TOO_LARGE" | null;
  skipped: Flight | null;
  offer: string | null;
};

export type ContactKind = "phone" | "telegram" | "email";
export type ConfirmInput = Cart & {
  name: string;
  contactKind: ContactKind;
  contact: string;
  key: string;
  offer: string;
  trackingToken?: string;
};
export type Receipt = {
  number: string;
  departureAt: string;
  totalKop: number;
  trackingValid?: boolean;
  trackingProof?: string;
};

export type Status = "confirmed" | "in_transit" | "delivered" | "cancelled";
export type Timeline = { status: Status; at: string };
export type Tracking = {
  number: string;
  status: Status;
  departureAt: string;
  destination: Pick<Direction, "name" | "lat" | "lng">;
  events: Timeline[];
};

export type TrackedOrder = Pick<Tracking, "number" | "status" | "departureAt"> & {
  id: string;
  destination: string;
};

export type Issue = {
  code: string;
  message: string;
  fields?: Record<string, string>;
  quote?: Quote;
};
export type Result<T> = { ok: true; data: T } | { ok: false; error: Issue };
