import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { signedDraft, type SignedDraft } from "./schema";

export const draftTtlMs = 10 * 60 * 1000;

function sign(adminId: string, payload: string) {
  if (!process.env.AUTH_SECRET) throw new Error("Не настроено подписание черновиков.");
  return createHmac("sha256", process.env.AUTH_SECRET)
    .update(JSON.stringify(["cob-admin-agent/v1", adminId, payload])).digest();
}

export function issueDraft(adminId: string, draft: SignedDraft) {
  const payload = Buffer.from(JSON.stringify(draft), "utf8").toString("base64url");
  return payload + "." + sign(adminId, payload).toString("hex");
}

export function readDraft(adminId: string, token: string, now = Date.now()): SignedDraft | null {
  const match = /^([A-Za-z0-9_-]{1,2000})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return null;
  const [, payload, hex] = match;
  if (!timingSafeEqual(sign(adminId, payload), Buffer.from(hex, "hex"))) return null;
  try {
    const draft = signedDraft.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return draft.success && draft.data.exp > now && draft.data.exp <= now + draftTtlMs ? draft.data : null;
  } catch {
    return null;
  }
}
