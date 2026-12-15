import { describe, expect, it } from "vitest";
import { isReviewableAttachment, redactPrivateData } from "./privacy";

describe("private data redaction", () => {
  it("hides email addresses before sending questions", () => {
    expect(redactPrivateData("Escribe a ana.perez+clan@example.com.")).toBe(
      "Escribe a [DATO PRIVADO].",
    );
  });
  it("hides national and international cellphone numbers", () => {
    expect(redactPrivateData("Celular 3001234567, WhatsApp +57 (310) 234-5678.")).toBe(
      "Celular [DATO PRIVADO], WhatsApp [DATO PRIVADO].",
    );
  });
  it("hides numeric and alphanumeric identity document numbers", () => {
    expect(
      redactPrivateData(
        "Cédula: 1.023.456.789; pasaporte: AB1234567; DNI: 12345678Z; documento: 45678 y sigo.",
      ),
    ).toBe(
      "Cédula: [DATO PRIVADO]; pasaporte: [DATO PRIVADO]; DNI: [DATO PRIVADO]; documento: [DATO PRIVADO] y sigo.",
    );
  });
  it("filters fullwidth characters and invisible separators", () => {
    expect(redactPrivateData("ana\u200B@example.com ３００１２３４５６７")).toBe(
      "[DATO PRIVADO] [DATO PRIVADO]",
    );
  });
  it("preserves ordinary questions and small numbers", () => {
    expect(redactPrivateData("Dame 3 ideas para 2026; ¿cuánto es 2 + 2?")).toBe(
      "Dame 3 ideas para 2026; ¿cuánto es 2 + 2?",
    );
  });
  it("blocks images and unsupported files regardless of declared model vision", () => {
    expect(
      isReviewableAttachment({ mediaType: "image/png", url: "data:image/png;base64,AA==" }),
    ).toBe(false);
    expect(
      isReviewableAttachment({ mediaType: "text/plain", url: "data:text/plain;base64,AA==" }),
    ).toBe(false);
  });
  it("rejects mismatched file types and external URLs", () => {
    expect(
      isReviewableAttachment({ mediaType: "application/pdf", url: "data:image/png;base64,AA==" }),
    ).toBe(false);
    expect(
      isReviewableAttachment({ mediaType: "application/pdf", url: "https://example.com/file.pdf" }),
    ).toBe(false);
  });
});
