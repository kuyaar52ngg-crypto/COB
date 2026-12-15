const orderId = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const orderIdPattern = new RegExp("^" + orderId + "$");
const ownerToken = new RegExp("^cob2\\.(" + orderId + ")\\.([0-9a-f]{64})$");
const receiptToken = /^[a-f0-9]{128}$/;

export const MAX_TRACKING_TOKEN_LENGTH = 128;

export function isTrackingOrderId(value: string) {
  return orderIdPattern.test(value);
}

type Access =
  | { kind: "legacy"; token: string }
  | { kind: "owner"; id: string; signature: string };

export function parseTrackingToken(value?: string): Access | undefined {
  if (!value) return undefined;
  if (receiptToken.test(value)) return { kind: "legacy", token: value };
  const parts = ownerToken.exec(value);
  if (parts) return { kind: "owner", id: parts[1], signature: parts[2] };
}

export function tokenFromFragment(hash: string) {
  const token = hash.startsWith("#") ? hash.slice(1) : "";
  return parseTrackingToken(token) ? token : undefined;
}
