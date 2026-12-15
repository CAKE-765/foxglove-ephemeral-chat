export const PRIVATE_DATA = "[DATO PRIVADO]";
export const BLOCKED_ATTACHMENT =
  "Adjunto bloqueado por privacidad. Solo puedo revisar PDF con texto seleccionable en todas sus páginas y sin imágenes. No se envió la pregunta al modelo.";

// Conservative pattern matching, not an assurance of complete anonymization.
export function redactPrivateData(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.[\p{L}]{2,}/gu, PRIVATE_DATA)
    .replace(
      /\b((?:c[eé]dula(?:\s+de\s+(?:ciudadan[ií]a|identidad))?|documento(?:\s+de\s+identidad)?|dni|nie|pasaporte|identificaci[oó]n|c\.?\s*c\.?|t\.?\s*i\.?)\s*(?:(?:n[uú]mero|nro\.?|no\.?|n[º°])\s*)?[:#=\-]?\s*)([A-Z]{0,3}\d(?:[ .-]?\d){3,14}[A-Z]?)\b/gi,
      (_match, label: string, value: string) =>
        /\d/.test(value) ? `${label}${PRIVATE_DATA}` : `${label}${value}`,
    )
    .replace(/\b(?:[XYZ]\d{7}[A-Z]|\d{8}[A-Z])\b/gi, PRIVATE_DATA)
    .replace(/(?<![\p{L}\p{N}])\+?\d(?:[\d .()\-]*\d)?(?![\p{L}\p{N}])/gu, (value) => {
      const digits = value.replace(/\D/g, "").length;
      return digits >= 7 ? PRIVATE_DATA : value;
    });
}

export function isReviewableAttachment(file: { mediaType: string; url: string }): boolean {
  return file.mediaType === "application/pdf" && /^data:application\/pdf;base64,/i.test(file.url);
}
