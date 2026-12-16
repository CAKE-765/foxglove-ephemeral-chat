import { describe, expect, it } from "vitest";
import {
  filterFreeModels,
  isFreeTextChatModel,
  openRouterErrorMessage,
  PREFERRED_MODEL,
  type CatalogModel,
} from "./free-models";

const model: CatalogModel = {
  id: "liquid/lfm-3-1.7b:free",
  name: "LiquidAI: LFM3-1.7B (free)",
  endpoints: ["/api/v1/chat/completions"],
  pricing: { prompt: "0", completion: "0" },
  architecture: { inputModalities: ["text"], outputModalities: ["text"] },
};
describe("free OpenRouter model rules", () => {
  it("requires the :free suffix even when both prices are zero", () => {
    expect(isFreeTextChatModel({ ...model, id: "liquid/lfm-3-1.7b" })).toBe(false);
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
  it("defaults to LiquidAI with zero-priced :free variants only", () => {
    expect(PREFERRED_MODEL).toBe("liquid/lfm-3-1.7b:free");
    expect(
      filterFreeModels([
        model,
        { ...model, id: "paid/model", pricing: { prompt: "1", completion: "1" } },
      ]),
    ).toEqual([{ id: PREFERRED_MODEL, name: model.name, supportsImages: false }]);
  });
  it("allows the requested LiquidAI model", () => {
    expect(isFreeTextChatModel({ ...model, id: "liquid/lfm-3-1.7b:free" })).toBe(true);
  });
  it("allows the requested Recursive Flint model", () => {
    expect(isFreeTextChatModel({ ...model, id: "recursive/flint-v1.1:free" })).toBe(true);
  });
  it("allows the requested NVIDIA Super VL model", () => {
    expect(isFreeTextChatModel({ ...model, id: "nvidia/nemotron-3.5-super-vl:free" })).toBe(true);
  });
  it("rejects every other model even if it is free", () => {
    expect(isFreeTextChatModel({ ...model, id: "baidu/ernie-5.5-flash-preview:free" })).toBe(false);
    expect(isFreeTextChatModel({ ...model, id: "nvidia/nemotron-3.5-lightning:free" })).toBe(false);
    expect(isFreeTextChatModel({ ...model, id: "~recursive/flint-latest:free" })).toBe(false);
  });
  it("returns only the three requested models from a larger catalog", () => {
    const ids = [
      "liquid/lfm-3-1.7b:free",
      "recursive/flint-v1.1:free",
      "nvidia/nemotron-3.5-super-vl:free",
    ];
    const catalog = [...ids, "baidu/ernie-5.5-flash-preview:free"].map((id) => ({ ...model, id }));
    expect(filterFreeModels(catalog).map((entry) => entry.id)).toEqual(ids);
  });
  it("gives a specific rate limit recovery", () => {
    expect(openRouterErrorMessage(429)).not.toEqual(openRouterErrorMessage(500));
  });
});
