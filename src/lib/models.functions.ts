import { createServerFn } from "@tanstack/react-start";
import type { ModelCatalog } from "./free-models";

export const getFreeModels = createServerFn({ method: "GET" }).handler(
  async (): Promise<ModelCatalog> => {
    try {
      const { loadFreeModels } = await import("./openrouter.server");
      return { models: await loadFreeModels(), error: null };
    } catch {
      return {
        models: [],
        error: "No pude consultar el catálogo de OpenRouter. Vuelve a cargar los modelos.",
      };
    }
  },
);
