import { OpenRouter } from "@openrouter/sdk";
import { filterFreeModels } from "./free-models";

export class PDFReadError extends Error {
  constructor() {
    super(
      "No pude extraer texto del PDF. Prueba un PDF con texto seleccionable; no se utilizará un servicio de lectura de pago.",
    );
  }
}

export async function extractPDFText(url: string, filename: string) {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const encoded = url.split(",")[1];
    if (!encoded) throw new PDFReadError();
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const pdf = await getDocumentProxy(bytes, { maxImageSize: 1 });
    try {
      const { text } = await extractText(pdf, { mergePages: true });
      if (!text.trim()) throw new PDFReadError();
      return { type: "text" as const, text: `Documento adjunto (${filename}):\n${text}` };
    } finally {
      await pdf.cleanup();
    }
  } catch {
    throw new PDFReadError();
  }
}

export async function loadFreeModels(
  client = new OpenRouter({ retryConfig: { strategy: "none" } }),
) {
  const pages = await client.models.list();
  const models = [];
  for await (const page of pages) models.push(...page.result.data);
  return filterFreeModels(models);
}
