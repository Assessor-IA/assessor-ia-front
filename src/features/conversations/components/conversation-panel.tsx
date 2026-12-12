"use client";

import { ArrowRightLeft, MessagesSquare, Send } from "lucide-react";
import { useEffect, useRef } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { usePermission, useSession } from "@/features/auth/hooks";
import { formatTime, waitingText } from "@/lib/format";
import { cn, initials } from "@/lib/utils";

import { channelLabels, handoffReasonLabels, modeBadge, modeLabels } from "../constants";
import { useConversation, useReturnToBot, useSendMessage, useTakeOver } from "../hooks";
import { useConversationsUi } from "../store";
import type { ConversationDetail } from "../types";
import { HandoffDialog } from "./handoff-dialog";
import { MessageBubble } from "./message-bubble";

export function ConversationPanel() {
  const selectedId = useConversationsUi((s) => s.selectedId);
  const { data, isPending, isError } = useConversation(selectedId);

  if (!selectedId) {
    return (
      <EmptyState icon={MessagesSquare} title="Escolha uma conversa" description="Ela aparece aqui com o histórico." />
    );
  }
  if (isPending) return <Skeleton className="h-[70dvh] min-h-[420px] rounded-xl lg:h-full lg:min-h-0" />;
  if (isError || !data) return <EmptyState title="Não foi possível abrir esta conversa" />;

  return (
    <div className="flex min-h-0 min-w-0 animate-reveal flex-col gap-4 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-rows-[minmax(0,1fr)]">
      <Thread conversation={data} />
      <Details conversation={data} />
      <HandoffDialog conversationId={data.id} />
    </div>
  );
}

const banners: Record<ConversationDetail["mode"], { text: string; className: string }> = {
  bot: {
    text: "O bot está respondendo. Se precisar de uma pessoa, transfira e informe o motivo.",
    className: "bg-accent text-accent-foreground",
  },
  queue: { text: "Na fila da empresa. O bot está pausado.", className: "bg-danger-soft text-danger" },
  human: {
    text: "Em atendimento humano. O bot confere isso antes de qualquer envio.",
    className: "bg-warning-soft text-warning",
  },
  closed: { text: "Conversa encerrada.", className: "bg-secondary text-secondary-foreground" },
};

function Thread({ conversation }: { conversation: ConversationDetail }) {
  const { data: me } = useSession();
  const setHandoffOpen = useConversationsUi((s) => s.setHandoffOpen);
  const takeOver = useTakeOver(conversation.id);
  const returnToBot = useReturnToBot(conversation.id);
  const isMine = conversation.mode === "human" && conversation.assignee?.id === me?.id;
  // Raio-x das respostas do bot: só para quem edita os agentes.
  const canInspect = usePermission("agents:manage");
  const logRef = useRef<HTMLDivElement>(null);

  // Mantém a última mensagem visível quando chegam novas.
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [conversation.id, conversation.messages.length]);

  const banner = banners[conversation.mode];
  const bannerText =
    conversation.mode === "human" && conversation.assignee && !isMine
      ? `Em atendimento com ${conversation.assignee.name}.`
      : conversation.mode === "queue"
        ? queueBanner(conversation)
        : banner.text;

  return (
    <section
      aria-labelledby="conversa-titulo"
      className="flex h-[70dvh] min-h-[420px] min-w-0 flex-col overflow-hidden rounded-xl border bg-card lg:h-auto lg:min-h-0 lg:flex-1"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-teal-100 text-sm font-semibold text-teal-900">
            {initials(conversation.contactName)}
          </span>
          <div>
            <h2 id="conversa-titulo" className="font-semibold">
              {conversation.contactName}
            </h2>
            <p className="text-sm text-muted-foreground">{channelLabels[conversation.channel]}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {conversation.mode === "bot" && (
            <Button variant="outline-primary" onClick={() => setHandoffOpen(true)}>
              <ArrowRightLeft aria-hidden="true" />
              Transferir para humano
            </Button>
          )}
          {conversation.mode === "queue" && (
            <Button onClick={() => takeOver.mutate()} loading={takeOver.isPending}>
              Assumir conversa
            </Button>
          )}
          {isMine && (
            <Button variant="outline-primary" onClick={() => returnToBot.mutate()} loading={returnToBot.isPending}>
              Devolver ao bot
            </Button>
          )}
        </div>
      </header>

      <p role="status" className={cn("px-4 py-2.5 text-sm", banner.className)}>
        {bannerText}
      </p>

      {/* `relative`: os textos sr-only dos balões (position: absolute) ficam presos a esta área e são
          cortados pela rolagem dela. Sem isso, eles se posicionam pela página e a esticam para baixo. */}
      <div
        ref={logRef}
        role="log"
        aria-label="Mensagens"
        aria-live="polite"
        className="relative flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto bg-muted/40 px-4 py-5"
      >
        {conversation.messages.map((m) => (
          <MessageBubble key={m.id} message={m} conversationId={canInspect ? conversation.id : undefined} />
        ))}
      </div>

      {isMine ? (
        <Composer conversationId={conversation.id} />
      ) : (
        <p className="border-t px-4 py-3.5 text-sm text-muted-foreground">
          {conversation.mode === "queue"
            ? "Assuma a conversa para responder."
            : conversation.mode === "bot"
              ? "Para responder pessoalmente, transfira para atendimento humano."
              : "Somente quem está atendendo pode responder."}
        </p>
      )}
    </section>
  );
}

/** "Na fila há 6 min · Cliente pediu uma pessoa. Assuma para responder. O bot está pausado." */
function queueBanner(conversation: ConversationDetail) {
  const handoff = conversation.handoff;
  const waiting = handoff ? waitingText("Na fila", handoff.at) : "Na fila da empresa";
  const reason = handoff ? ` · ${handoffReasonLabels[handoff.reason]}` : "";
  return `${waiting}${reason}. Assuma para responder. O bot está pausado.`;
}

function Composer({ conversationId }: { conversationId: string }) {
  const draft = useConversationsUi((s) => s.drafts[conversationId] ?? "");
  const setDraft = useConversationsUi((s) => s.setDraft);
  const clearDraft = useConversationsUi((s) => s.clearDraft);
  const send = useSendMessage(conversationId);

  const submit = () => {
    const text = draft.trim();
    if (!text || send.isPending) return;
    send.mutate(text, { onSuccess: () => clearDraft(conversationId) });
  };

  return (
    <form
      className="flex items-end gap-2 border-t p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="resposta" className="sr-only">
        Sua resposta
      </label>
      <Textarea
        id="resposta"
        rows={2}
        value={draft}
        onChange={(e) => setDraft(conversationId, e.target.value)}
        onKeyDown={(e) => {
          // Enter envia; Shift + Enter quebra linha. Ignora o Enter que confirma acentuação/IME.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        aria-describedby="resposta-dica"
        placeholder="Escreva sua resposta"
        className="min-h-11 resize-none"
      />
      <Button type="submit" size="icon" aria-label="Enviar resposta" disabled={!draft.trim()} loading={send.isPending}>
        <Send />
      </Button>
      <p id="resposta-dica" className="sr-only">
        Enter envia. Shift + Enter quebra a linha.
      </p>
    </form>
  );
}

function Details({ conversation }: { conversation: ConversationDetail }) {
  const owner =
    conversation.mode === "bot"
      ? "Bot"
      : conversation.mode === "queue"
        ? "Fila da empresa"
        : conversation.assignee?.name;

  return (
    <aside
      aria-labelledby="detalhes-titulo"
      className="flex h-fit shrink-0 flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <h2 id="detalhes-titulo" className="text-sm font-semibold">
        Detalhes
      </h2>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 2xl:grid-cols-1">
        <Item label="Contato">{conversation.contactHandle}</Item>
        <Item label="Situação">
          <Badge variant={modeBadge[conversation.mode]}>{modeLabels[conversation.mode]}</Badge>
        </Item>
        <Item label="Responsável">{owner ?? "Sem responsável"}</Item>
        <Item label="Último transbordo">
          {conversation.handoff ? (
            <span className="flex flex-col gap-0.5">
              <span>
                {conversation.handoff.origin === "auto"
                  ? "Automático"
                  : `Manual, por ${conversation.handoff.requestedBy}`}
              </span>
              <span className="text-muted-foreground">
                {handoffReasonLabels[conversation.handoff.reason]} · {formatTime(conversation.handoff.at)}
              </span>
              {conversation.handoff.note && (
                <span className="text-muted-foreground">“{conversation.handoff.note}”</span>
              )}
            </span>
          ) : (
            "Nenhum"
          )}
        </Item>
      </dl>
    </aside>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
