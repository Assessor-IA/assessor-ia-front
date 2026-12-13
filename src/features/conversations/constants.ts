import type { BadgeVariant } from "@/components/ui/badge";

import type { AttentionKind, Channel, ConversationFilter, ConversationMode, HandoffReason } from "./types";

export const handoffReasonLabels: Record<HandoffReason, string> = {
  no_answer: "Bot não soube responder",
  customer_requested: "Cliente pediu uma pessoa",
  complaint: "Reclamação ou insatisfação",
  system_action: "Precisa de ação no sistema",
  negotiation: "Negociação ou exceção",
  rule: "Regra de encaminhamento",
  security: "Tentativa de manipulação",
  other: "Outro",
};

export const channelLabels: Record<Channel, string> = {
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  internal: "Chat interno",
};

export const modeLabels: Record<ConversationMode, string> = {
  bot: "Bot",
  queue: "Na fila",
  human: "Em atendimento",
  closed: "Encerrada",
};

export const modeBadge: Record<ConversationMode, BadgeVariant> = {
  bot: "success",
  queue: "danger",
  human: "warning",
  closed: "neutral",
};

export const filterLabels: Record<ConversationFilter, string> = {
  all: "Todas",
  queue: "Na fila",
  mine: "Minhas",
  bot: "Bot",
};

/** Selo na lista de conversas e título do aviso. */
export const attentionLabels: Record<AttentionKind, string> = {
  queue: "Nova conversa na fila",
  awaiting_reply: "Aguardando sua resposta",
  assigned: "Transferida para você",
};

/** Intervalo de atualização da caixa. No MVP é polling; WebSocket fica para depois. */
export const CONVERSATIONS_POLL_MS = 10_000;
export const THREAD_POLL_MS = 5_000;
