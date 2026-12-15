// @vitest-environment node
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { preparePrivateConversation } from "./chat-privacy.server";
import { extractPDFText } from "./openrouter.server";

const { send, catalog } = vi.hoisted(() => ({ send: vi.fn(), catalog: vi.fn() }));
vi.mock("@openrouter/sdk", () => ({
  OpenRouter: class {
    chat = { send };
  },
}));
vi.mock("./openrouter.server", async (original) => ({
  ...(await original<typeof import("./openrouter.server")>()),
  loadFreeModels: catalog,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));

async function fixture(name: string) {
  const bytes = await readFile(new URL(`../test/fixtures/privacy-${name}.pdf`, import.meta.url));
  return `data:application/pdf;base64,${bytes.toString("base64")}`;
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("server privacy boundary", () => {
  it("filters PDF text and all prior turns without forwarding bytes or filenames", async () => {
    const url = await fixture("readable");
    const result = await preparePrivateConversation([
      {
        role: "user",
        text: "Mi correo es ana@example.com",
        files: [{ mediaType: "application/pdf", url, filename: "personal@example.com.pdf" }],
      },
      { role: "assistant", text: "Tu celular es 3001234567" },
      { role: "user", text: "Continúa" },
    ]);
    expect(result).toEqual([
      {
        role: "user",
        content:
          "Mi correo es [DATO PRIVADO]\n\nDocumento adjunto:\nCorreo: [DATO PRIVADO] Celular: [DATO PRIVADO] Documento: [DATO PRIVADO]",
      },
      { role: "assistant", content: "Tu celular es [DATO PRIVADO]" },
      { role: "user", content: "Continúa" },
    ]);
    expect(JSON.stringify(result)).not.toContain(url);
    expect(JSON.stringify(result)).not.toContain("personal@example.com");
  });
  it("blocks the whole PDF if even one page has no extractable text", async () => {
    await expect(extractPDFText(await fixture("partial"))).rejects.toThrow();
  });
  it("blocks PDFs containing images instead of silently ignoring them", async () => {
    await expect(extractPDFText(await fixture("image"))).rejects.toThrow();
  });
  it("blocks corrupt PDFs and attachments on assistant turns", async () => {
    await expect(
      preparePrivateConversation([
        {
          role: "user",
          text: "Lee",
          files: [{ mediaType: "application/pdf", url: "data:application/pdf;base64,AAAA" }],
        },
      ]),
    ).rejects.toThrow("Adjunto bloqueado");
    await expect(
      preparePrivateConversation([
        {
          role: "assistant",
          text: "Lee",
          files: [{ mediaType: "application/pdf", url: await fixture("readable") }],
        },
      ]),
    ).rejects.toThrow("Adjunto bloqueado");
  });
  it("sends only redacted questions and PDF text through the actual chat handler", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-only-placeholder");
    catalog.mockResolvedValue([{ id: "test/model:free", supportsImages: true }]);
    send.mockImplementation(async () =>
      (async function* () {
        yield { choices: [{ delta: { content: "Recibido" }, finishReason: "stop" }] };
      })(),
    );
    const { Route } = await import("../routes/api.chat");
    const route = Route as unknown as {
      options: {
        server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } };
      };
    };
    const response = await route.options.server.handlers.POST({
      request: new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test/model:free",
          messages: [
            {
              role: "user",
              text: "Celular 3001234567",
              files: [
                {
                  mediaType: "application/pdf",
                  url: await fixture("readable"),
                  filename: "secret@example.com.pdf",
                },
              ],
            },
          ],
        }),
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"type":"done"');
    const request = send.mock.calls[0]?.[0];
    expect(request?.chatRequest.messages[1]).toEqual({
      role: "user",
      content:
        "Celular [DATO PRIVADO]\n\nDocumento adjunto:\nCorreo: [DATO PRIVADO] Celular: [DATO PRIVADO] Documento: [DATO PRIVADO]",
    });
    expect(JSON.stringify(request)).not.toContain("secret@example.com");
    expect(JSON.stringify(request)).not.toContain("base64");
  });
  it("rejects images before any OpenRouter call, even when sent directly to the handler", async () => {
    const { Route } = await import("../routes/api.chat");
    const route = Route as unknown as {
      options: {
        server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } };
      };
    };
    const response = await route.options.server.handlers.POST({
      request: new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test/model:free",
          messages: [
            {
              role: "user",
              text: "Lee",
              files: [{ mediaType: "image/png", url: "data:image/png;base64,AAAA" }],
            },
          ],
        }),
      }),
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Adjunto bloqueado");
    expect(send).not.toHaveBeenCalled();
    expect(catalog).not.toHaveBeenCalled();
  });
});
