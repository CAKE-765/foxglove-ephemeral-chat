import { describe, expect, it } from "vitest";
import {
  filterFreeModels,
  isFreeTextChatModel,
  openRouterErrorMessage,
  PREFERRED_MODEL,
  type CatalogModel,
} from "./free-models";

const model: CatalogModel = {
  id: "baidu/ernie-5.5-flash-preview:free",
  name: "Baidu: ERNIE-5.5-Flash-Preview (free)",
  endpoints: ["/api/v1/chat/completions"],
  pricing: { prompt: "0", completion: "0" },
  architecture: { inputModalities: ["text"], outputModalities: ["text"] },
};
describe("free OpenRouter model rules", () => {
  it("requires the :free suffix even when both prices are zero", () => {
    expect(isFreeTextChatModel({ ...model, id: "baidu/ernie-5.5-flash-preview" })).toBe(false);
  });
  it("requires a zero input price", () => {
    expect(
      isFreeTextChatModel({ ...model, pricing: { prompt: "0.000001", completion: "0" } }),
    ).toBe(false);
  });
  it("requires a zero output price", () => {
    expect(
      isFreeTextChatModel({ ...model, pricing: { prompt: "0", completion: "0.000001" } }),
    ).toBe(false);
  });
  it("rejects missing or invalid price values instead of interpreting them as zero", () => {
    expect(isFreeTextChatModel({ ...model, pricing: { prompt: "", completion: "0" } })).toBe(false);
  });
  it("requires text input", () => {
    expect(
      isFreeTextChatModel({
        ...model,
        architecture: { inputModalities: ["image"], outputModalities: ["text"] },
      }),
    ).toBe(false);
  });
  it("requires text output", () => {
    expect(
      isFreeTextChatModel({
        ...model,
        architecture: { inputModalities: ["text"], outputModalities: ["image"] },
      }),
    ).toBe(false);
  });
  it("requires the chat completions endpoint", () => {
    expect(isFreeTextChatModel({ ...model, endpoints: ["/api/v1/embeddings"] })).toBe(false);
  });
  it("includes the selected Baidu model with zero-priced :free variants only", () => {
    expect(PREFERRED_MODEL).toBe("baidu/ernie-5.5-flash-preview:free");
    expect(
      filterFreeModels([
        model,
        { ...model, id: "paid/model", pricing: { prompt: "1", completion: "1" } },
      ]),
    ).toEqual([{ id: PREFERRED_MODEL, name: model.name, supportsImages: false }]);
  });
  it("gives a specific rate limit recovery", () => {
    expect(openRouterErrorMessage(429)).not.toEqual(openRouterErrorMessage(500));
  });
});
