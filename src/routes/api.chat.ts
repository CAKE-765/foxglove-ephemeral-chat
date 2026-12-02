import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { openRouterErrorMessage } from "@/lib/free-models";

const schema = z.object({
  model: z.string().min(1).endsWith(":free"),
  messages: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      text: z.string(),
      files: z
        .array(
          z.object({
            url: z.string().startsWith("data:"),
            mediaType: z.string(),
            filename: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
  style: z.enum(["balanced", "brief", "detailed"]).default("balanced"),
});

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        if (origin && origin !== new URL(request.url).origin)
          return new Response("Forbidden", { status: 403 });
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success)
          return Response.json(
            { error: "No pude leer tu mensaje. Inténtalo otra vez." },
            { status: 400 },
          );
        const apiKey = process.env["OPENROUTER_API_KEY"];
        if (!apiKey)
          return Response.json(
            {
              error:
                "Configura OPENROUTER_API_KEY en la opción segura de secretos para conectar FoxAI.",
            },
            { status: 503 },
          );
        const { OpenRouter } = await import("@openrouter/sdk");
        const { OpenRouterError } = await import("@openrouter/sdk/models/errors");
        const { loadFreeModels, extractPDFText, PDFReadError } =
          await import("@/lib/openrouter.server");
        const client = new OpenRouter({
          apiKey,
          appTitle: "FoxAI",
          retryConfig: { strategy: "none" },
        });
        let models;
        try {
          models = await loadFreeModels(client);
        } catch {
          return Response.json(
            {
              error:
                "No pude verificar los precios actuales de OpenRouter. Por seguridad, no se envió tu solicitud.",
            },
            { status: 503 },
          );
        }
        const selected = models.find((model) => model.id === parsed.data.model);
        if (!selected)
          return Response.json(
            {
              error:
                "El modelo seleccionado ya no está disponible como chat gratuito (:free, entrada y salida a cero). Elige otro modelo gratuito.",
            },
            { status: 400 },
          );
        if (
          !selected.supportsImages &&
          parsed.data.messages.some((message) =>
            message.files?.some((file) => file.mediaType.startsWith("image/")),
          )
        )
          return Response.json(
            {
              error:
                "Este modelo solo acepta texto. Para conservar tus imágenes, elige un modelo gratuito con visión, como Gemma o Nemotron VL.",
            },
            { status: 400 },
          );
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: object) =>
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            try {
              const conversation = await Promise.all(
                parsed.data.messages.map(async (message) =>
                  message.role === "assistant"
                    ? { role: "assistant" as const, content: message.text }
                    : {
                        role: "user" as const,
                        content: [
                          { type: "text" as const, text: message.text },
                          ...(await Promise.all(
                            (message.files ?? []).map((file) =>
                              file.mediaType.startsWith("image/")
                                ? {
                                    type: "image_url" as const,
                                    imageUrl: { url: file.url, detail: "auto" as const },
                                  }
                                : extractPDFText(file.url, file.filename ?? "documento.pdf"),
                            ),
                          )),
                        ],
                      },
                ),
              );
              const result = await client.chat.send({
                chatRequest: {
                  model: selected.id,
                  stream: true,
                  provider: {
                    allowFallbacks: false,
                    maxPrice: { prompt: "0", completion: "0", request: "0" },
                  },
                  messages: [
                    {
                      role: "system",
                      content: `Eres FoxAI, un compañero inteligente, cálido y creativo con mascota de zorro. Responde en español salvo que el usuario pida otro idioma. Ayuda a aprender, programar, escribir y generar ideas. Usa markdown legible y ejemplos útiles. Sé honesto sobre tus límites y nunca afirmes haber realizado acciones que no has hecho. Estilo de respuesta: ${parsed.data.style === "brief" ? "breve y directo" : parsed.data.style === "detailed" ? "detallado y didáctico" : "claro y equilibrado"}.`,
                    },
                    ...conversation,
                  ],
                },
              });
              let receivedText = false;
              for await (const event of result) {
                if (event.error) {
                  emit({
                    type: "error",
                    message: openRouterErrorMessage(event.error.code),
                  });
                  controller.close();
                  return;
                }
                const choice = event.choices[0];
                const text = choice?.delta.content ?? choice?.delta.refusal;
                if (text) {
                  receivedText = true;
                  emit({ type: "delta", text });
                }
                if (choice?.finishReason === "length" || choice?.finishReason === "error") {
                  emit({
                    type: "error",
                    message:
                      "El modelo interrumpió la respuesta. Se conserva lo recibido; puedes pedirle que continúe.",
                  });
                  controller.close();
                  return;
                }
              }
              if (!receivedText) {
                emit({
                  type: "error",
                  message:
                    "El modelo terminó sin devolver texto. Prueba nuevamente o elige otro modelo gratuito.",
                });
                controller.close();
                return;
              }
              emit({ type: "done" });
            } catch (error) {
              // Never log SDK errors: they may contain credential-bearing request metadata.
              emit({
                type: "error",
                message:
                  error instanceof PDFReadError
                    ? error.message
                    : openRouterErrorMessage(
                        error instanceof OpenRouterError ? error.statusCode : undefined,
                      ),
              });
            }
            controller.close();
          },
        });
        return new Response(stream, {
          headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
