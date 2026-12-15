import { describe, expect, it, vi } from "vitest";
import { assistantCart, topics } from "@/components/assistant/topics";
import { modelInput, topicFor, validatedPhrase } from "@/server/assistant/context";
import { askProvider, FREE_GATEWAY_MODEL, providerConfig } from "@/server/assistant/provider";
import { BodyTooLarge } from "@/server/assistant/body";

describe("assistant", () => {
  it("определяет три поддерживаемые темы, не обрабатывает посторонние вопросы", () => {
    expect(topicFor(topics.fare.question)).toBe("fare");
    expect(topicFor("Как считается доставка?")).toBe("fare");
    expect(topicFor(topics.flight.question)).toBe("flight");
    expect(topicFor("Когда отправка?")).toBe("flight");
    expect(topicFor(topics.cargo.question)).toBe("cargo");
    expect(topicFor("Какая погода в Якутске?")).toBeUndefined();
    expect(assistantCart({
      directionId: "ykt", items: [{ kind: "custom", name: "Контакт test@example.invalid", quantity: 1, weightKg: "2", volumeM3: "0.005" }],
    })).toEqual({
      directionId: "ykt", items: [{ kind: "custom", quantity: 1, weightKg: "2" }],
    });
  });

  it("не принимает неподтверждённые суммы, даты, ссылки и обещания даже в тексте без чисел", () => {
    const input = modelInput("fare");
    expect(validatedPhrase(" " + input.variants[0] + " ", input)).toBe(input.variants[0]);
    for (const candidate of ["", "9 081 ₽", "29 декабря", "Отправка гарантирована.", "https://example.invalid", "я".repeat(361)]) {
      expect(validatedPhrase(candidate, input)).toBeUndefined();
    }
  });

  it("только явные бесплатные режимы, OIDC не нужен для конфигурации или местной справки", async () => {
    const oidc = vi.fn(() => "test-oidc");
    expect(providerConfig({ ASSISTANT_PROVIDER: "local", VERCEL: "1", AI_GATEWAY_MODEL: FREE_GATEWAY_MODEL }, oidc)).toBeUndefined();
    expect(providerConfig({ ASSISTANT_PROVIDER: "vercel", VERCEL: "1", AI_GATEWAY_MODEL: "nvidia/paid" }, oidc)).toBeUndefined();
    expect(providerConfig({ ASSISTANT_PROVIDER: "openrouter", OPENROUTER_MODEL: "provider/paid" }, oidc)).toBeUndefined();
    const none = async () => null;
    const candidate = providerConfig({ ASSISTANT_PROVIDER: "openrouter", OPENROUTER_MODEL: "provider/approved:free" }, oidc, none)!;
    const unused = vi.fn<typeof fetch>();
    await expect(askProvider(candidate, modelInput("cargo"), unused)).resolves.toBeUndefined();
    expect(unused).not.toHaveBeenCalled();
    const config = providerConfig({ ASSISTANT_PROVIDER: "vercel", VERCEL: "1", AI_GATEWAY_MODEL: FREE_GATEWAY_MODEL }, oidc);
    expect(config).toBeDefined();
    expect(oidc).not.toHaveBeenCalled();
    const input = modelInput("cargo");
    const send = vi.fn<typeof fetch>(async () => Response.json({
      choices: [{ finish_reason: "stop", message: { content: input.variants[1] } }],
    }));
    if (!config) throw new Error("Конфигурация не создана.");
    await expect(askProvider(config, input, send)).resolves.toBe(input.variants[1]);
    expect(oidc).toHaveBeenCalledOnce();
    const [endpoint, options] = send.mock.calls[0];
    expect(endpoint).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect(options).toMatchObject({ headers: { Authorization: "Bearer test-oidc" }, redirect: "error" });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      model: FREE_GATEWAY_MODEL, providerOptions: { gateway: { only: ["nvidia"] } },
      reasoning: { effort: "none" }, stream: false,
    });
  });

  it("обрывает ожидание провайдера и ограничивает тело без Content-Length", async () => {
    const config = providerConfig({
      ASSISTANT_PROVIDER: "openrouter", OPENROUTER_MODEL: "provider/approved:free",
    }, undefined, async () => "test-only-provider-token");
    if (!config) throw new Error("Конфигурация не создана.");
    const send = vi.fn<typeof fetch>(async (_endpoint, options) => new Promise((_, reject) => {
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
    }));
    const keepAlive = setTimeout(() => {}, 120);
    try {
      await expect(askProvider(config, modelInput("cargo"), send, 10)).rejects.toMatchObject({ name: "TimeoutError" });
    } finally {
      clearTimeout(keepAlive);
    }
    const largeResponse = new Response("я".repeat(8193));
    const giant = vi.fn<typeof fetch>(async () => largeResponse);
    await expect(askProvider(config, modelInput("cargo"), giant)).rejects.toBeInstanceOf(BodyTooLarge);
  });
});
