<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Compose the chat transcript, messages and composer from installed AI Elements primitives; this preserves accessible streaming-chat behavior.
- Keep conversation state in an in-memory reducer only, with no thread routes or saved history; the selected chat mode is a single temporary session.
- Stream AI responses from the same-origin `/api/chat` server route using the official OpenRouter SDK, adapting native events into NDJSON; secrets and model prompts stay server-side.
- Fetch the live OpenRouter catalog through the official SDK and use the same free-model predicate for the selector and pre-inference validation; fail closed on catalog failures and prohibit paid routing or automatic model replacement.
- Keep the permitted model IDs in the shared free-model predicate; a single allowlist prevents the selector and server validation from accepting different models.
- Redact private-data patterns with the shared privacy filter and recheck the entire history server-side before inference; this prevents browser bypasses and later-turn leaks.
- Review PDF attachments with edge-compatible unpdf, rejecting unreadable pages and image-bearing PDFs; send only filtered text without filenames or file bytes, since images cannot be reliably inspected.
- Define brand styling and semantic colors centrally in `src/styles.css`; reusable tokens keep the interface consistent.
- Keep the app bounded to the viewport with independent scroll areas for the welcome screen, conversation and sidebar; short windows must not clip content above the screen or hide the composer.
