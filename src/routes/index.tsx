import { createFileRoute } from "@tanstack/react-router";
import { FoxAssistant } from "@/components/fox-assistant";
import { getFreeModels } from "@/lib/models.functions";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  loader: () => getFreeModels(),
  head: () => ({
    meta: [
      { title: "FoxAI · Tu compañero para aprender y crear" },
      {
        name: "description",
        content:
          "Conversa con FoxAI, tu compañero inteligente para programar, aprender, escribir y generar ideas creativas.",
      },
      { property: "og:title", content: "FoxAI · Tu compañero para aprender y crear" },
      {
        property: "og:description",
        content: "Una pequeña ayuda, grandes ideas. Aprende, crea y resuelve problemas con FoxAI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  return <FoxAssistant initialCatalog={Route.useLoaderData()} />;
}
