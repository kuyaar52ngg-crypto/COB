import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import type { CargoEstimate, Cart } from "@/lib/contracts";

const sessionName = "cob-cargo";
const lifetime = 24 * 60 * 60;

function signature(session: string, weightKg: string, volumeCm3: number, expiresAt: number) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Недоступна подпись оценки.");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["cargo:v1", session, weightKg, volumeCm3, expiresAt])).digest();
}

export async function issueEstimate(weightKg: string, volumeCm3: number): Promise<CargoEstimate> {
  const jar = await cookies();
  const saved = jar.get(sessionName)?.value;
  const session = saved && /^[a-f0-9]{64}$/.test(saved) ? saved : randomBytes(32).toString("hex");
  const expiresAt = Date.now() + lifetime * 1000;
  const proof = signature(session, weightKg, volumeCm3, expiresAt).toString("hex");
  jar.set(sessionName, session, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: lifetime,
  });
  return { volumeCm3, expiresAt, proof };
}

// Общая серверная граница для расчёта, подтверждения, ответа помощника.
// Подпись относится к одной упаковке: количество можно менять без нового запроса к ИИ.
export async function verifiedCargo(cart: Cart): Promise<Cart> {
  const withPhoto = cart.items.some(item => item.kind === "custom" && item.estimate);
  const session = withPhoto ? (await cookies()).get(sessionName)?.value : undefined;
  const items = cart.items.map((item, index) => {
    if (item.kind !== "custom") return item;
    const { kind, name, quantity, weightKg, estimate } = item;
    if (estimate) {
      const { expiresAt, volumeCm3, proof } = estimate;
      if (!session || expiresAt <= Date.now() || !/^[a-f0-9]{64}$/.test(proof)
        || !timingSafeEqual(signature(session, weightKg, volumeCm3, expiresAt), Buffer.from(proof, "hex"))) {
        throw new z.ZodError([{
          code: "custom", path: ["items", index, "estimate"],
          message: "Оценка недействительна. Измените груз: выберите расчёт по весу или добавьте фото заново.",
        }]);
      }
    }
    // Старое поле volumeM3 никогда не влияет ни на стоимость, ни на остаток рейса.
    return { kind, name, quantity, weightKg, estimate };
  });
  return { directionId: cart.directionId, items };
}
