import { OpenRouter } from "@openrouter/sdk";
import { filterFreeModels } from "./free-models";

export class PDFReadError extends Error {
  constructor() {
    super(
      "No pude extraer texto del PDF. Prueba un PDF con texto seleccionable; no se utilizará un servicio de lectura de pago.",
    );
  }
}

export async function extractPDFText(url: string) {
  try {
    const { getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
    if (!/^data:application\/pdf;base64,/i.test(url)) throw new PDFReadError();
    const encoded = url.split(",")[1];
    if (!encoded) throw new PDFReadError();
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new PDFReadError();
    const pdf = await getDocumentProxy(bytes, { stopAtErrors: true, verbosity: 0 });
    try {
      const { OPS } = await getResolvedPDFJS();
      const imageOps = new Set(
        Object.entries(OPS)
          .filter(([name]) => /image/i.test(name))
          .map(([, value]) => value),
      );
      const pages: string[] = [];
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index);
        const operators = await page.getOperatorList();
        if (operators.fnArray.some((op) => imageOps.has(op))) throw new PDFReadError();
        const textContent = await page.getTextContent();
        const text = textContent.items.map((item) => ("str" in item ? item.str : "")).join(" ");
        if (!text.trim() || /\uFFFD/.test(text)) throw new PDFReadError();
        pages.push(text);
      }
      if (!pages.length) throw new PDFReadError();
      return { type: "text" as const, text: pages.join("\n\n") };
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
