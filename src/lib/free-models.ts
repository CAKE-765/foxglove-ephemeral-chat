export const ALLOWED_MODEL_IDS = [
  "liquid/lfm-3-1.7b:free",
  "recursive/flint-v1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
] as const;
export const PREFERRED_MODEL: string = ALLOWED_MODEL_IDS[0];

export type CatalogModel = {
  id: string;
  name: string;
  endpoints: string[];
  pricing: { prompt: string; completion: string };
  architecture: { inputModalities: string[]; outputModalities: string[] };
};
export type FreeModel = { id: string; name: string; supportsImages: boolean };
export type ModelCatalog = { models: FreeModel[]; error: string | null };

function isZeroPrice(value: string) {
  return /^0+(?:\.0+)?(?:e[+-]?\d+)?$/i.test(value.trim());
}

export function isFreeTextChatModel(model: CatalogModel): boolean {
  return (
    ALLOWED_MODEL_IDS.some((id) => id === model.id) &&
    model.id.endsWith(":free") &&
    isZeroPrice(model.pricing.prompt) &&
    isZeroPrice(model.pricing.completion) &&
    model.architecture.inputModalities.includes("text") &&
    model.architecture.outputModalities.includes("text") &&
    model.endpoints.includes("/api/v1/chat/completions")
  );
}

export function filterFreeModels(models: CatalogModel[]): FreeModel[] {
  return models
    .filter(isFreeTextChatModel)
    .map((model) => ({
      id: model.id,
      name: model.name,
      supportsImages: model.architecture.inputModalities.includes("image"),
    }))
    .sort((a, b) =>
      a.id === PREFERRED_MODEL ? -1 : b.id === PREFERRED_MODEL ? 1 : a.name.localeCompare(b.name),
    );
}

export function openRouterErrorMessage(status?: number): string {
  if (status === 429)
    return "Se alcanzó un límite de OpenRouter o del modelo gratuito. Espera antes de volver a intentar; no se cambiará a un modelo de pago.";
  if (status === 401 || status === 403)
    return "OpenRouter rechazó el acceso. Revisa el secreto OPENROUTER_API_KEY y los permisos de tu cuenta.";
  if (status === 402)
    return "OpenRouter bloqueó la solicitud por un límite de la cuenta. Revisa sus límites; FoxAI no utilizará modelos de pago.";
  if (status === 404 || status === 503 || status === 502)
    return "El modelo gratuito no está disponible ahora. Puedes esperar o elegir otro modelo gratuito.";
  if (status === 400 || status === 422)
    return "El modelo no aceptó este mensaje o sus adjuntos. Revisa el contenido o elige otro modelo gratuito.";
  return "Falló la conexión con OpenRouter. Tu mensaje sigue aquí; vuelve a intentarlo cuando quieras.";
}
