import "server-only";
import sharp from "sharp";
import { MAX_PHOTO_BYTES } from "@/lib/order/cargo";
import { OrderError } from "@/server/orders/error";

const limitInputPixels = 16_000_000;

async function readPhoto(request: Request) {
  const tooLarge = () => new OrderError(413, { code: "VALIDATION", message: "Фото должно быть не больше 3 МБ." });
  if (Number(request.headers.get("content-length")) > MAX_PHOTO_BYTES) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new OrderError(422, { code: "VALIDATION", message: "Выберите фото." });
  const buffer = Buffer.alloc(MAX_PHOTO_BYTES);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > MAX_PHOTO_BYTES) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    return buffer.subarray(0, size);
  } finally {
    reader.releaseLock();
  }
}

// Никаких SVG, внешних ссылок, документов или вложений с произвольной разметкой.
function rasterType(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
}

export async function cleanPhoto(request: Request, type: string) {
  const bytes = await readPhoto(request);
  const invalid = () => new OrderError(422, { code: "VALIDATION", message: "Нужно обычное фото JPEG, PNG или WebP до 16 Мп." });
  if (rasterType(bytes) !== type) throw invalid();
  try {
    const input = sharp(bytes, { limitInputPixels, failOn: "warning" });
    const meta = await input.metadata();
    if ("image/" + meta.format !== type || (meta.pages ?? 1) !== 1 || meta.width * meta.height > limitInputPixels) {
      throw invalid();
    }
    // Внешнему сервису достаётся только новое изображение. EXIF, GPS и имя файла не переносятся.
    const jpg = await input.rotate().resize(768, 768, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff" }).jpeg({ quality: 80 }).timeout({ seconds: 4 }).toBuffer();
    return "data:image/jpeg;base64," + jpg.toString("base64");
  } catch {
    throw invalid();
  }
}
