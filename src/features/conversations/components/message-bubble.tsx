import { Lock, Mic } from "lucide-react";

import { RichText } from "@/components/ui/rich-text";
import { RunInsightToggle } from "@/features/reports/components/run-insight";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Message } from "../types";

const MEDIA_LABEL: Record<"image" | "video" | "document", string> = {
  image: "Imagem restrita",
  video: "Arquivo restrito",
  document: "Arquivo restrito",
};

/** Explicação ao passar o mouse (e para leitores de tela). */
export const MEDIA_HELP =
  "Por segurança, fotos e arquivos enviados pelo cliente não são abertos nem guardados: podem ser documentos pessoais. O cliente recebeu um aviso para escrever ou mandar áudio.";

/** Sobre o áudio: o arquivo não fica guardado, então não há como ouvir. */
export const AUDIO_HELP =
  "O áudio foi transcrito automaticamente e descartado em seguida: não fica guardado e não pode ser ouvido depois. A transcrição pode ter erros.";
export const AUDIO_NOT_TRANSCRIBED =
  "Não foi possível transcrever este áudio (ou ele passou de 3 minutos). O cliente recebeu um pedido para escrever.";

/** "0:42", "3:00". */
export function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function AudioMessage({ message }: { message: Message }) {
  const duration = message.media?.durationSeconds;
  const transcribed = message.media?.transcribed ?? false;
  return (
    <div
      className="flex flex-col gap-1.5 rounded-2xl rounded-bl-sm border bg-card px-3.5 py-2.5 text-sm"
      title={AUDIO_HELP}
    >
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Mic aria-hidden className="size-3.5 shrink-0" />
        <span>Áudio{duration != null ? ` · ${formatDuration(duration)}` : ""}</span>
        {transcribed ? <span>· Transcrição automática</span> : null}
      </p>
      {transcribed ? (
        <p className="leading-relaxed whitespace-pre-wrap">{message.text}</p>
      ) : (
        <p className="text-muted-foreground">{AUDIO_NOT_TRANSCRIBED}</p>
      )}
      <span className="sr-only">{AUDIO_HELP}</span>
    </div>
  );
}

/**
 * `conversationId`: só para quem edita os agentes. Com ele, a resposta do bot ganha o raio-x
 * ("Como a IA respondeu").
 */
export function MessageBubble({ message, conversationId }: { message: Message; conversationId?: string }) {
  if (message.author === "system") {
    return (
      <p className="self-center rounded-full bg-secondary px-3 py-1.5 text-center text-xs text-secondary-foreground">
        {message.text} · {formatTime(message.createdAt)}
      </p>
    );
  }

  const fromCustomer = message.author === "customer";
  const caption =
    message.author === "bot"
      ? `Bot${message.agentLabel ? ` · ${message.agentLabel}` : ""}`
      : message.author === "agent"
        ? (message.authorName ?? "Equipe")
        : null;
  const media = message.media;

  return (
    <div className={cn("flex max-w-[80%] flex-col gap-1", fromCustomer ? "self-start" : "items-end self-end")}>
      {media?.kind === "audio" ? (
        // Sem player: o áudio foi descartado depois da transcrição.
        <AudioMessage message={message} />
      ) : media ? (
        // Sem miniatura, link nem nome de arquivo: o arquivo nunca foi baixado.
        <p
          title={MEDIA_HELP}
          className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-dashed bg-muted px-3.5 py-2.5 text-sm text-muted-foreground"
        >
          <Lock aria-hidden className="size-4 shrink-0" />
          <span>{MEDIA_LABEL[media.kind]}</span>
          <span className="sr-only">. {MEDIA_HELP}</span>
        </p>
      ) : message.author === "bot" ? (
        // O bot escreve com parágrafos, listas e negrito.
        <RichText
          text={message.text}
          className="rounded-2xl rounded-br-sm bg-teal-50 px-3.5 py-2.5 text-sm leading-relaxed text-teal-950"
        />
      ) : (
        <p
          className={cn(
            "rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
            fromCustomer && "rounded-bl-sm border bg-card",
            message.author === "agent" && "rounded-br-sm bg-primary text-primary-foreground",
          )}
        >
          {message.text}
        </p>
      )}
      <span className="text-xs text-muted-foreground">
        {caption ? `${caption} · ` : ""}
        {formatTime(message.createdAt)}
      </span>
      {conversationId && message.author === "bot" && message.runId && (
        <RunInsightToggle conversationId={conversationId} runId={message.runId} />
      )}
    </div>
  );
}
