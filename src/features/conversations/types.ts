import { z } from "zod";

/** Contratos das conversas, alinhados com os schemas Pydantic do módulo conversations do FastAPI. */

export const channelSchema = z.enum(["telegram", "whatsapp", "internal"]);
export const conversationModeSchema = z.enum(["bot", "queue", "human", "closed"]);

/** A mesma lista serve para o transbordo automático e para o manual, para os indicadores compararem. */
export const handoffReasonSchema = z.enum([
  "no_answer",
  "customer_requested",
  "complaint",
  "system_action",
  "negotiation",
  /** Regra de encaminhamento da empresa (Agentes, "Precisa de uma pessoa"). Só o atendimento automático usa. */
  "rule",
  /** Tentativa de manipular o bot, bloqueada pela proteção (decisão 0025 do backend). Só o automático usa. */
  "security",
  "other",
]);

/** Motivos que alguém da equipe pode escolher no transbordo manual ("rule" e "security" são só do automático). */
export const manualHandoffReasonSchema = handoffReasonSchema.exclude(["rule", "security"]);

export const handoffSchema = z.object({
  origin: z.enum(["auto", "manual"]),
  reason: handoffReasonSchema,
  note: z.string().nullable(),
  requestedBy: z.string().nullable(),
  at: z.iso.datetime(),
});

export const personRefSchema = z.object({ id: z.string(), name: z.string() });

export const conversationSummarySchema = z.object({
  id: z.string(),
  contactName: z.string(),
  channel: channelSchema,
  lastMessage: z.string(),
  lastMessageAt: z.iso.datetime(),
  mode: conversationModeSchema,
  assignee: personRefSchema.nullable(),
  handoff: handoffSchema.nullable(),
});

/**
 * Arquivo que o cliente mandou pelo Telegram ou WhatsApp.
 * - Foto, vídeo ou documento: não é baixado, lido nem guardado (decisão 0017 do backend). Só o tipo
 *   e o tamanho, quando o canal informa. Sem nome de arquivo, link nem miniatura.
 * - Áudio: transcrito e descartado (decisão 0018). O texto da mensagem é a transcrição automática.
 *   Não há player: o áudio não existe mais.
 */
export const mediaKindSchema = z.enum(["image", "video", "document", "audio"]);

export const mediaSchema = z.object({
  kind: mediaKindSchema,
  sizeBytes: z.number().int().nonnegative().nullable(),
  /** Duração do áudio, em segundos. null nos outros tipos e quando não se sabe. */
  durationSeconds: z.number().int().nonnegative().nullable(),
  /** Áudio cujo `text` é a transcrição automática. false nos outros tipos e no áudio sem transcrição. */
  transcribed: z.boolean(),
});

export const messageSchema = z.object({
  id: z.string(),
  author: z.enum(["customer", "bot", "agent", "system"]),
  /**
   * Numa mensagem com `media`, é o marcador fixo ("[o cliente enviou uma imagem, ...]"); no áudio
   * transcrito, é a transcrição.
   */
  text: z.string(),
  createdAt: z.iso.datetime(),
  authorName: z.string().nullable(),
  /** Para mensagens do bot: agente e versão que responderam. */
  agentLabel: z.string().nullable(),
  media: mediaSchema.nullable(),
  /** Resposta do bot: o atendimento que a produziu, para o raio-x. Ausente nas mensagens antigas. */
  runId: z.string().nullish(),
});

export const conversationDetailSchema = conversationSummarySchema.extend({
  contactHandle: z.string(),
  messages: z.array(messageSchema),
});

export type Channel = z.infer<typeof channelSchema>;
export type ConversationMode = z.infer<typeof conversationModeSchema>;
export type HandoffReason = z.infer<typeof handoffReasonSchema>;
export type Handoff = z.infer<typeof handoffSchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;
export type Message = z.infer<typeof messageSchema>;
export type MediaKind = z.infer<typeof mediaKindSchema>;

export type ConversationFilter = "all" | "queue" | "mine" | "bot";

/**
 * O que precisa de quem está logado (GET /conversations/attention). Nunca traz texto de mensagem nem a
 * nota do transbordo: os avisos podem aparecer na notificação do sistema, com a tela bloqueada.
 */
export const attentionKindSchema = z.enum([
  /** Na fila da empresa, esperando alguém assumir. Todos os perfis recebem. */
  "queue",
  /** Conversa da pessoa em que a última mensagem é do cliente. */
  "awaiting_reply",
  /** Outra pessoa transferiu para ela, e ninguém escreveu desde então. */
  "assigned",
]);

export const attentionItemSchema = z.object({
  conversationId: z.string(),
  contactName: z.string(),
  channel: channelSchema,
  kind: attentionKindSchema,
  /** Desde quando espera: o transbordo ou a última mensagem do cliente. */
  since: z.iso.datetime(),
  handoff: z
    .object({ origin: z.enum(["auto", "manual"]), reason: handoffReasonSchema, requestedBy: z.string().nullable() })
    .nullable(),
});

export const attentionSchema = z.object({
  queue: z.number().int(),
  awaitingReply: z.number().int(),
  assigned: z.number().int(),
  /** A fila primeiro (espera mais antiga antes), depois as que aguardam resposta e as transferidas. */
  items: z.array(attentionItemSchema),
});

export type AttentionKind = z.infer<typeof attentionKindSchema>;
export type AttentionItem = z.infer<typeof attentionItemSchema>;
export type Attention = z.infer<typeof attentionSchema>;

export const handoffInputSchema = z.object({
  reason: manualHandoffReasonSchema,
  note: z.string().max(280, "Use até 280 caracteres.").optional(),
  /** "queue" = fila da empresa, "me" = quem está transferindo, ou o id de um funcionário. */
  assignTo: z.string(),
  notifyCustomer: z.boolean(),
});

export type HandoffInput = z.infer<typeof handoffInputSchema>;
