import { useEffect, useReducer, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import type { ChatStatus, UIMessage } from "ai";
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Code2,
  Copy,
  FileText,
  Heart,
  Lightbulb,
  Menu,
  MessageSquare,
  Mic,
  PanelLeftClose,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageAction,
  MessageActions,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputButton,
  usePromptInputAttachments,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { sessionReducer } from "@/lib/chat-session";
import { PREFERRED_MODEL, type ModelCatalog } from "@/lib/free-models";
import { getFreeModels } from "@/lib/models.functions";
import { BLOCKED_ATTACHMENT, isReviewableAttachment, redactPrivateData } from "@/lib/privacy";
import foxAsset from "@/assets/fox-mascot.asset.json";

const suggestions = [
  {
    title: "Ayúdame a programar",
    subtitle: "Dale vida a tu próximo proyecto",
    icon: Code2,
    tone: "coding",
    prompt: "Quiero aprender a programar. ¿Por dónde puedo empezar?",
  },
  {
    title: "Explícame algo nuevo",
    subtitle: "Un poco de curiosidad, mucho más",
    icon: BookOpen,
    tone: "learning",
    prompt: "Explícame un concepto fascinante de ciencia de forma sencilla.",
  },
  {
    title: "Ayúdame a escribir",
    subtitle: "Encuentra las palabras perfectas",
    icon: PenLine,
    tone: "writing",
    prompt: "Ayúdame a escribir un texto. Hazme preguntas para encontrar las palabras perfectas.",
  },
  {
    title: "Genera ideas creativas",
    subtitle: "Las grandes ideas empiezan aquí",
    icon: Lightbulb,
    tone: "creative",
    prompt: "Dame cinco ideas creativas para un proyecto personal que pueda empezar esta semana.",
  },
];

function Attachments() {
  const attachments = usePromptInputAttachments();
  return (
    <>
      {attachments.files.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pt-3">
          {attachments.files.map((file) => (
            <div
              key={file.id}
              className="flex items-center gap-2 rounded-md bg-accent px-2 py-1 text-xs text-primary"
            >
              <FileText className="size-3" />
              <span className="max-w-40 truncate">{file.filename}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Quitar ${file.filename}`}
                onClick={() => attachments.remove(file.id)}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function AttachmentButton() {
  const attachments = usePromptInputAttachments();
  return (
    <PromptInputButton
      aria-label="Adjuntar archivo"
      tooltip="Adjuntar PDF"
      onClick={() => attachments.openFileDialog()}
    >
      <Paperclip />
    </PromptInputButton>
  );
}

type SpeechInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult:
    | ((event: {
        results: { [index: number]: { [index: number]: { transcript: string } } };
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

export function FoxAssistant({ initialCatalog }: { initialCatalog: ModelCatalog }) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [selectedModel, setSelectedModel] = useState(PREFERRED_MODEL);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const fetchModels = useServerFn(getFreeModels);
  const [messages, dispatch] = useReducer(sessionReducer, []);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<ChatStatus>("ready");
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<"settings" | "privacy" | "profile" | null>(null);
  const [style, setStyle] = useState<"balanced" | "brief" | "detailed">("balanced");
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const speechRef = useRef<SpeechInstance | null>(null);
  const busy = status === "submitted" || status === "streaming";
  const availableModel = catalog.models.find((model) => model.id === selectedModel);

  async function refreshModels() {
    setRefreshingModels(true);
    try {
      setCatalog(await fetchModels());
    } catch {
      setCatalog({ models: [], error: "No pude consultar OpenRouter. Inténtalo otra vez." });
    } finally {
      setRefreshingModels(false);
    }
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (!busy && !modal) inputRef.current?.focus();
  }, [busy, modal]);
  useEffect(
    () => () => {
      speechRef.current?.stop();
    },
    [],
  );

  function resetChat() {
    if (busy) return;
    dispatch({ type: "reset" });
    setError("");
    setInput("");
    setStatus("ready");
    setMenuOpen(false);
    inputRef.current?.focus();
  }

  function choosePrompt(prompt: string) {
    setInput(prompt);
    setMenuOpen(false);
    inputRef.current?.focus();
  }

  function startVoice() {
    if (listening) {
      speechRef.current?.stop();
      return;
    }
    const browser = window as Window & {
      SpeechRecognition?: new () => SpeechInstance;
      webkitSpeechRecognition?: new () => SpeechInstance;
    };
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setError(
        "El dictado no está disponible en este navegador. Puedes escribir tu pregunta o usar Chrome.",
      );
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "es-ES";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setInput((prev) => `${prev}${prev ? " " : ""}${transcript}`);
    };
    recognition.onend = () => {
      setListening(false);
      inputRef.current?.focus();
    };
    recognition.onerror = () => {
      setListening(false);
      setError("No pude acceder al micrófono. Revisa el permiso de tu navegador.");
    };
    speechRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setError("");
    } catch {
      setError("No pude iniciar el micrófono. Inténtalo otra vez.");
    }
  }

  async function sendMessage(message: PromptInputMessage) {
    if (busy || (!message.text.trim() && !message.files.length)) return;
    if (!availableModel) {
      setError(
        "El modelo seleccionado no está disponible como gratuito. Actualiza el catálogo o elige otro modelo gratuito.",
      );
      throw new Error("Selected free model unavailable");
    }
    if (message.files.some((file) => !isReviewableAttachment(file))) {
      setError(BLOCKED_ATTACHMENT);
      throw new Error("Unreviewable attachment");
    }
    const user: UIMessage = {
      id: crypto.randomUUID(),
      role: "user",
      parts: [{ type: "text", text: message.text.trim() }, ...message.files],
    };
    const assistantId = crypto.randomUUID();
    const history = [...messages, user];
    setInput("");
    setError("");
    setStatus("submitted");
    inputRef.current?.focus();
    const abort = new AbortController();
    abortRef.current = abort;
    let text = "";
    let hasAssistant = false;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          model: selectedModel,
          style,
          messages: history.map((item) => ({
            role: item.role,
            text: redactPrivateData(
              item.parts
                .filter((part) => part.type === "text")
                .map((part) => part.text)
                .join("\n"),
            ),
            files: item.parts.filter((part) => part.type === "file"),
          })),
        }),
      });
      if (!response.ok) {
        const failure: unknown = await response.json().catch(() => null);
        throw new Error(
          failure &&
            typeof failure === "object" &&
            "error" in failure &&
            typeof failure.error === "string"
            ? failure.error
            : "FoxAI no pudo conectarse. Tu mensaje sigue aquí; intenta de nuevo.",
        );
      }
      if (!response.body)
        throw new Error("OpenRouter no devolvió una respuesta. Inténtalo de nuevo.");
      dispatch({ type: "append", message: user });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;
      const processLine = (line: string) => {
        if (!line.trim()) return;
        const event: unknown = JSON.parse(line);
        if (!event || typeof event !== "object" || !("type" in event)) return;
        if (event.type === "done") completed = true;
        if (event.type === "error" && "message" in event && typeof event.message === "string")
          throw new Error(event.message);
        if (event.type === "delta" && "text" in event && typeof event.text === "string") {
          if (!hasAssistant) {
            dispatch({
              type: "append",
              message: { id: assistantId, role: "assistant", parts: [{ type: "text", text: "" }] },
            });
            hasAssistant = true;
          }
          text += event.text;
          dispatch({ type: "update", id: assistantId, text });
          setStatus("streaming");
        }
      };
      while (true) {
        const chunk = await reader.read();
        buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) processLine(line);
        if (chunk.done) {
          processLine(buffer);
          break;
        }
      }
      if (!completed)
        throw new Error(
          "La conexión se interrumpió. Se conserva lo recibido; puedes intentarlo de nuevo.",
        );
      setStatus("ready");
    } catch (cause) {
      if (abort.signal.aborted) setStatus("ready");
      else {
        setError(
          cause instanceof TypeError || cause instanceof SyntaxError
            ? "Falló la conexión con OpenRouter. Tu pregunta se conserva; comprueba tu conexión y vuelve a intentarlo."
            : cause instanceof Error
              ? cause.message
              : "No pude completar la respuesta.",
        );
        setStatus("error");
        setInput((current) => current || message.text);
        throw new Error("OpenRouter request failed");
      }
    } finally {
      abortRef.current = null;
      inputRef.current?.focus();
    }
  }

  return (
    <TooltipProvider>
      <div className="fox-app">
        <aside className={`fox-sidebar ${menuOpen ? "open" : ""}`}>
          <div className="fox-brand">
            <img src={foxAsset.url} alt="" className="fox-logo" />
            <span>
              Fox<span>AI</span>
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Cerrar menú"
              className="fox-mobile-menu ml-auto"
              onClick={() => setMenuOpen(false)}
            >
              <PanelLeftClose />
            </Button>
          </div>
          <Button className="fox-new" onClick={resetChat} disabled={busy}>
            <Plus className="size-4" />
            Nuevo chat
            <span className="ml-auto text-primary-foreground/60">
              <PenLine className="size-3.5" />
            </span>
          </Button>
          <div className="fox-nav-label">Tu espacio</div>
          <Button
            variant="ghost"
            className="fox-nav-item active"
            onClick={() => {
              setMenuOpen(false);
              inputRef.current?.focus();
            }}
          >
            <MessageSquare />
            Conversación
          </Button>
          <div className="fox-session">
            {messages.length ? "Tu conversación de ahora" : "Un espacio para tus ideas."}
            <br />
            <span className="text-xs">Chats temporales, sin guardar.</span>
          </div>
          <div className="fox-nav-label">Herramientas</div>
          <Button
            variant="ghost"
            className="fox-nav-item"
            onClick={() => choosePrompt(suggestions[2]?.prompt ?? "Ayúdame a escribir")}
          >
            <PenLine />
            Asistente de escritura
          </Button>
          <Button
            variant="ghost"
            className="fox-nav-item"
            onClick={() => choosePrompt(suggestions[0]?.prompt ?? "Ayúdame a programar")}
          >
            <Code2 />
            Ayuda con código
          </Button>
          <Button
            variant="ghost"
            className="fox-nav-item"
            onClick={() => choosePrompt(suggestions[3]?.prompt ?? "Genera ideas creativas")}
          >
            <Lightbulb />
            Ideas creativas
          </Button>
          <div className="fox-sidebar-bottom">
            <div className="mx-2 mb-5 flex items-center gap-2 border-b border-border pb-5 text-xs text-muted-foreground">
              <Heart className="size-3.5 text-primary" />
              <span>Una pequeña ayuda. Grandes ideas.</span>
            </div>
            <Button variant="ghost" className="fox-nav-item" onClick={() => setModal("settings")}>
              <Settings2 />
              Configuración
            </Button>
            <Button variant="ghost" className="fox-nav-item" onClick={() => setModal("privacy")}>
              <ShieldCheck />
              Privacidad
            </Button>
            <div className="fox-profile">
              <div className="fox-avatar">TÚ</div>
              <div className="flex-1">
                <div className="text-xs font-semibold">Tu espacio personal</div>
                <div className="mt-1 text-[10px] text-muted-foreground">Sesión de invitado</div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Ver perfil"
                onClick={() => setModal("profile")}
              >
                <ChevronsUpDown className="size-3.5" />
              </Button>
            </div>
          </div>
        </aside>
        <main className="fox-main">
          <header className="fox-header">
            <div className="fox-header-title">
              <Button
                variant="ghost"
                size="icon-sm"
                className="fox-mobile-menu"
                aria-label="Abrir menú"
                onClick={() => setMenuOpen(true)}
              >
                <Menu />
              </Button>
              <span>FoxAI</span>
              <span className="text-muted-foreground">
                <ChevronDown className="size-3.5" />
              </span>
              <span className="fox-status">
                <span className="fox-status-dot" />
                Tu compañero AI
              </span>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" className="fox-private" onClick={() => setModal("privacy")}>
                  <ShieldCheck className="size-3.5" />
                  <span>Chat temporal</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Tu conversación no se guarda</TooltipContent>
            </Tooltip>
          </header>
          {messages.length === 0 ? (
            <div className="fox-welcome-scroll">
              <section className="fox-welcome">
                <div className="fox-mascot-wrap">
                  <img
                    src={foxAsset.url}
                    alt="FoxAI, tu adorable compañero de color violeta"
                    className="fox-mascot"
                  />
                  <span className="fox-hello">¡Hola, tú! ✨</span>
                </div>
                <h1>
                  ¡Hola! Soy <span>FoxAI</span> <span className="text-[27px]">🦊</span>
                </h1>
                <h2>¿En qué puedo ayudarte hoy?</h2>
                <p className="fox-welcome-description">
                  Tu compañero inteligente para aprender, crear y resolver problemas.
                </p>
                <div className="fox-suggestions">
                  {suggestions.map((suggestion) => (
                    <Button
                      variant="outline"
                      className="fox-suggestion"
                      key={suggestion.tone}
                      onClick={() => choosePrompt(suggestion.prompt)}
                    >
                      <span className={`fox-suggestion-icon ${suggestion.tone}`}>
                        <suggestion.icon className="size-4" />
                      </span>
                      <strong>{suggestion.title}</strong>
                      <small>{suggestion.subtitle}</small>
                    </Button>
                  ))}
                </div>
                <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                  Un mundo de posibilidades, una conversación a la vez{" "}
                  <Heart className="size-3 text-primary" />
                </p>
              </section>
            </div>
          ) : (
            <Conversation className="fox-chat">
              <ConversationContent className="py-6 px-2">
                {messages.map((message) => (
                  <Message from={message.role} key={message.id} className="fox-message">
                    {message.role === "assistant" && (
                      <div className="fox-assistant-label">
                        <img src={foxAsset.url} alt="" />
                        FoxAI
                      </div>
                    )}
                    <MessageContent
                      className={
                        message.role === "user"
                          ? "group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground"
                          : ""
                      }
                    >
                      {message.parts.map((part, index) =>
                        part.type === "text" ? (
                          <MessageResponse key={index}>{part.text}</MessageResponse>
                        ) : part.type === "file" ? (
                          <div key={index} className="flex items-center gap-2 text-xs">
                            <Paperclip className="size-3" />
                            {part.filename ?? "Archivo adjunto"}
                          </div>
                        ) : null,
                      )}
                    </MessageContent>
                    {message.role === "assistant" && !busy && (
                      <MessageActions>
                        <MessageAction
                          tooltip={copied === message.id ? "Copiado" : "Copiar respuesta"}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                message.parts
                                  .filter((part) => part.type === "text")
                                  .map((part) => part.text)
                                  .join("\n"),
                              );
                              setCopied(message.id);
                            } catch {
                              setError(
                                "No se pudo copiar. Puedes seleccionar el texto de la respuesta.",
                              );
                            }
                          }}
                        >
                          {copied === message.id ? <Check /> : <Copy />}
                        </MessageAction>
                      </MessageActions>
                    )}
                  </Message>
                ))}
                {status === "submitted" && (
                  <div className="fox-loading">
                    <img src={foxAsset.url} alt="FoxAI pensando" />
                    <Shimmer>FoxAI está pensando...</Shimmer>
                  </div>
                )}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>
          )}
          <div className="fox-composer-area">
            <div className="mb-2 flex min-w-0 items-center gap-2">
              <Select
                value={selectedModel}
                disabled={busy || refreshingModels}
                onValueChange={(value) => {
                  setSelectedModel(value);
                  setError("");
                  inputRef.current?.focus();
                }}
              >
                <SelectTrigger
                  aria-label="Modelo gratuito de OpenRouter"
                  className="h-8 min-w-0 max-w-full flex-1 border-0 bg-transparent text-xs shadow-none sm:max-w-sm [&>span]:truncate"
                >
                  <SelectValue placeholder="Selecciona un modelo gratuito">
                    {availableModel?.name ?? "Modelo seleccionado · no disponible"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-32px)]">
                  {catalog.models.map((model) => (
                    <SelectItem key={model.id} value={model.id} className="text-xs">
                      <span className="block max-w-[280px] truncate">
                        {model.name}
                        {model.supportsImages ? " · Visión" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Actualizar modelos gratuitos"
                    disabled={refreshingModels || busy}
                    onClick={refreshModels}
                  >
                    <RefreshCw className={refreshingModels ? "animate-spin" : ""} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Actualizar catálogo de OpenRouter</TooltipContent>
              </Tooltip>
              <span className="shrink-0 text-[10px] text-primary">:free · $0</span>
            </div>
            {(catalog.error || !availableModel) && (
              <p role="status" className="mb-2 text-xs text-destructive">
                {catalog.error ??
                  "El modelo seleccionado no está disponible como gratuito. Elige otro de los modelos permitidos o actualiza el catálogo."}
              </p>
            )}
            {error && (
              <div
                role="alert"
                className="mb-3 flex items-start justify-between gap-2 rounded-md bg-secondary px-3 py-2 text-xs text-destructive"
              >
                <span>{error}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Cerrar aviso"
                  onClick={() => setError("")}
                >
                  <X />
                </Button>
              </div>
            )}
            <PromptInput
              onSubmit={sendMessage}
              accept="application/pdf"
              multiple
              onError={() => setError(BLOCKED_ATTACHMENT)}
            >
              <Attachments />
              <PromptInputTextarea
                ref={inputRef}
                placeholder="Pregúntale algo a FoxAI..."
                value={input}
                onChange={(event) => setInput(event.target.value)}
                disabled={busy}
              />
              <PromptInputFooter className="fox-composer-footer">
                <div className="flex items-center gap-1 text-muted-foreground">
                  <AttachmentButton />
                  <PromptInputButton
                    tooltip={listening ? "Detener dictado" : "Dictar un mensaje"}
                    aria-label={listening ? "Detener dictado" : "Dictar un mensaje"}
                    onClick={startVoice}
                    className={listening ? "bg-accent text-primary" : ""}
                  >
                    <Mic />
                  </PromptInputButton>
                  <span className="ml-2 hidden items-center gap-1.5 border-l border-border pl-3 text-[10px] sm:flex">
                    <span className="fox-status-dot" />
                    {listening ? "Te escucho…" : "Un poquito de curiosidad es suficiente"}
                  </span>
                </div>
                <PromptInputSubmit
                  className="fox-send"
                  status={status}
                  disabled={!busy && (!input.trim() || !availableModel || refreshingModels)}
                  aria-label={busy ? "Detener respuesta" : "Enviar mensaje"}
                  onStop={() => abortRef.current?.abort()}
                >
                  {busy ? <Square className="size-4" /> : <ArrowUp className="size-4" />}
                </PromptInputSubmit>
              </PromptInputFooter>
            </PromptInput>
            <div className="fox-disclaimer">
              FoxAI puede cometer errores. Verifica la información importante.
              <span className="mx-1">·</span>Hecho con
              <Heart className="size-2.5 text-primary" />
            </div>
          </div>
        </main>
        <Dialog
          open={modal !== null}
          onOpenChange={(open) => {
            if (!open) setModal(null);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {modal === "settings"
                  ? "A tu manera"
                  : modal === "privacy"
                    ? "Tu privacidad importa"
                    : "Tu espacio personal"}
              </DialogTitle>
              <DialogDescription>
                {modal === "settings"
                  ? "Elige cómo quieres que FoxAI te responda."
                  : modal === "privacy"
                    ? "Una conversación temporal, sin historial guardado."
                    : "Estás conversando como invitado."}
              </DialogDescription>
            </DialogHeader>
            {modal === "settings" ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Estilo de las respuestas</label>
                  <Select
                    value={style}
                    onValueChange={(value) => {
                      if (value === "balanced" || value === "brief" || value === "detailed")
                        setStyle(value);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="balanced">Equilibrado</SelectItem>
                      <SelectItem value="brief">Breve y directo</SelectItem>
                      <SelectItem value="detailed">Detallado y didáctico</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    resetChat();
                    setModal(null);
                  }}
                >
                  <Trash2 />
                  Limpiar conversación
                </Button>
              </div>
            ) : (
              <div className="space-y-4 text-sm leading-6 text-muted-foreground">
                <p>
                  Los mensajes permanecen únicamente en esta página y desaparecen al recargar o
                  cerrar. No se crea una cuenta ni se guarda un historial.
                </p>
                <p>
                  Antes de enviar texto al modelo, FoxAI sustituye los correos, celulares y números
                  de documento detectados por [DATO PRIVADO], también en el texto de PDF. El archivo
                  original y su nombre no se envían al modelo. Se bloquean imágenes, otros formatos
                  y PDF que no puedan revisarse completos, incluidos los que contienen imágenes.
                </p>
                <p>
                  El filtro reconoce patrones y puede omitir datos escritos de formas inusuales.
                  Evita compartir información sensible. El texto original permanece visible solo en
                  tu conversación temporal; los PDF se revisan en el servidor de FoxAI.
                </p>
                <Button onClick={() => setModal(null)}>
                  Entendido
                  <ArrowRight />
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
