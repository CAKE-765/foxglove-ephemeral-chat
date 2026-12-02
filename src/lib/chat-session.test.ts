import { describe, expect, it } from "vitest";
import { sessionReducer } from "./chat-session";

describe("temporary conversation", () => {
  it("clears every message when a new unsaved conversation starts", () => {
    const messages = sessionReducer([], {
      type: "append",
      message: { id: "user-1", role: "user", parts: [{ type: "text", text: "Hola FoxAI" }] },
    });
    expect(messages).toHaveLength(1);
    expect(sessionReducer(messages, { type: "reset" })).toEqual([]);
  });
});
