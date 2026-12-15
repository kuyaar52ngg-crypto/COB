import { isAdmin, sameOrigin } from "@/server/access";
import { boundedText, BodyTooLarge } from "@/server/assistant/body";
import { AIUnavailableError, listModels } from "@/server/ai/provider";
import { changeProviderKey, command, StaleSettings, updateAISettings } from "@/server/ai/settings";
import { VaultUnavailable } from "@/server/ai/vault";
import { checkRateLimit } from "@/server/limits";

function reply(payload: object, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request) || !await isAdmin()) return reply({ error: "Нет доступа." }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) {
      return reply({ error: "Ожидается JSON." }, 415);
    }
    const raw = await boundedText(request.body, 2048);
    const parsed = command.safeParse(JSON.parse(raw));
    if (!parsed.success) return reply({ error: "Проверьте параметры." }, 422);
    const input = parsed.data;
    if (input.action === "setKey") {
      const url = new URL(request.url);
      const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if (url.protocol !== "https:" && process.env.VERCEL !== "1" && !loopback) {
        return reply({ error: "Ввод ключа доступен только по HTTPS." }, 403);
      }
    }
    // Emergency off and deletion never depend on a provider key or the listing quota.
    if (input.action !== "disable" && input.action !== "deleteKey" && !await checkRateLimit("ai-settings", "admin", 24, 60_000)) {
      return reply({ error: "Подождите минуту и попробуйте снова." }, 429);
    }
    if (input.action === "models") return reply(await listModels(input.provider));
    if (input.action === "setKey" || input.action === "deleteKey") return reply(await changeProviderKey(input));
    return reply({ settings: await updateAISettings(input) });
  } catch (error) {
    if (error instanceof BodyTooLarge) return reply({ error: "Слишком большой запрос." }, 413);
    if (error instanceof SyntaxError) return reply({ error: "Проверьте параметры." }, 422);
    if (error instanceof StaleSettings) return reply({ error: "Настройки уже изменились. Обновите страницу." }, 409);
    if (error instanceof AIUnavailableError && error.code === "INVALID_INPUT") {
      return reply({ error: "Выберите доступные модели из обновлённого списка." }, 422);
    }
    if (error instanceof AIUnavailableError && error.code === "UNCONFIGURED") {
      return reply({ error: "Ключ этого провайдера не сохранён или недоступен." }, 503);
    }
    if (error instanceof VaultUnavailable) return reply({ error: "Хранилище ключей недоступно." }, 503);
    return reply({ error: "Не удалось выполнить запрос. Проверьте подключение и доступ к моделям." }, 503);
  }
}
