import type { UIMessage } from "ai";

export type SessionAction =
  | { type: "append"; message: UIMessage }
  | { type: "update"; id: string; text: string }
  | { type: "reset" };

// Session state deliberately has no browser or database persistence.
export function sessionReducer(messages: UIMessage[], action: SessionAction): UIMessage[] {
  if (action.type === "reset") return [];
  if (action.type === "append") return [...messages, action.message];
  return messages.map((message) =>
    message.id === action.id
      ? { ...message, parts: [{ type: "text", text: action.text }] }
      : message,
  );
}
