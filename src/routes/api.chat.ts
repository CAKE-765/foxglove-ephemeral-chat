import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const schema = z.object({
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
        const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: object) =>
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            try {
              const result = await streamResponse({
                model: "openai/gpt-6.1-sol",
                instructions: `Eres FoxAI, un compañero inteligente, cálido y creativo con mascota de zorro. Responde en español salvo que el usuario pida otro idioma. Ayuda a aprender, programar, escribir y generar ideas. Usa markdown legible y ejemplos útiles. Sé honesto sobre tus límites y nunca afirmes haber realizado acciones que no has hecho. Estilo de respuesta: ${parsed.data.style === "brief" ? "breve y directo" : parsed.data.style === "detailed" ? "detallado y didáctico" : "claro y equilibrado"}.`,
                input: parsed.data.messages.map((message) =>
                  message.role === "assistant"
                    ? { role: "assistant" as const, content: message.text }
                    : {
                        role: "user" as const,
                        content: [
                          { type: "input_text" as const, text: message.text },
                          ...(message.files ?? []).map((file) =>
                            file.mediaType.startsWith("image/")
                              ? {
                                  type: "input_image" as const,
                                  image_url: file.url,
                                  detail: "auto" as const,
                                }
                              : {
                                  type: "input_file" as const,
                                  file_data: file.url,
                                  filename: file.filename ?? "documento.pdf",
                                },
                          ),
                        ],
                      },
                ),
              });
              for await (const event of result) {
                if (
                  event.type === "response.output_text.delta" ||
                  event.type === "response.refusal.delta"
                )
                  emit({ type: "delta", text: event.delta });
                if (event.type === "response.incomplete") {
                  emit({
                    type: "error",
                    message: "No pude completar la respuesta. Puedes volver a intentarlo.",
                  });
                  controller.close();
                  return;
                }
              }
              emit({ type: "done" });
            } catch (error) {
              if (error instanceof GatewayError)
                console.error("FoxAI generation", {
                  code: error.code,
                  ids: error.ids,
                  recovery: error.recovery,
                });
              else console.error("FoxAI generation failed", error);
              emit({
                type: "error",
                message:
                  error instanceof GatewayError && error.code === "payment_required"
                    ? "FoxAI necesita más créditos de IA. El propietario puede añadirlos en Lovable."
                    : "FoxAI no pudo responder en este momento. Tu mensaje sigue aquí; inténtalo de nuevo cuando quieras.",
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
