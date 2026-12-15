import { BLOCKED_ATTACHMENT, isReviewableAttachment, redactPrivateData } from "./privacy";
import { extractPDFText } from "./openrouter.server";

type InputMessage = {
  role: "user" | "assistant";
  text: string;
  files?: { mediaType: string; url: string; filename?: string | undefined }[] | undefined;
};

export class AttachmentPrivacyError extends Error {
  constructor() {
    super(BLOCKED_ATTACHMENT);
  }
}

// Review the entire history before any inference. Never forward file bytes,
// metadata, filenames or assistant-side attachments to the provider.
export async function preparePrivateConversation(
  messages: InputMessage[],
  readPDF: typeof extractPDFText = extractPDFText,
) {
  return Promise.all(
    messages.map(async (message) => {
      const content = [redactPrivateData(message.text)];
      for (const file of message.files ?? []) {
        if (message.role !== "user" || !isReviewableAttachment(file)) {
          throw new AttachmentPrivacyError();
        }
        try {
          const document = await readPDF(file.url);
          content.push(`Documento adjunto:\n${redactPrivateData(document.text)}`);
        } catch {
          throw new AttachmentPrivacyError();
        }
      }
      return { role: message.role, content: content.join("\n\n") };
    }),
  );
}
