/**
 * API simulada para desenvolver o front sem o FastAPI.
 * Responde as mesmas rotas e com os mesmos formatos combinados nos contratos.
 * Para trocar pelo backend real basta NEXT_PUBLIC_API_MOCK=false.
 */
import { handoffReasonLabels } from "@/features/conversations/constants";
import type {
  Attention,
  AttentionItem,
  ConversationDetail,
  HandoffInput,
  Message,
} from "@/features/conversations/types";

import { can } from "@/lib/permissions";

import { ApiError } from "../errors";
import { activeAssignees, mockUsers, nextId, seedConversations } from "./db";
import { createMember, listMembers, resetMemberPassword, setOwnPassword, updateMember } from "./team";
import {
  createSpecialist,
  discardChanges,
  getConfig,
  getVersion,
  keepSpecialist,
  listVersions,
  publish,
  removeSpecialist,
  restoreVersion,
  runTest,
  saveRouter,
  saveSpecialist,
  suggest,
  leavePresence,
  listPresence,
  touchPresence,
} from "./agents";
import {
  createBase,
  createTextDocument,
  listBases,
  listDocuments,
  patchDocument,
  reprocessDocument,
  uploadDocument,
} from "./knowledge";
import {
  connectTelegram,
  disconnect,
  getChannels,
  listEvents,
  saveTwilio,
  sendTest,
  validateTelegram,
  verifyWhatsapp,
} from "./channels";
import { getAiConfig, getUsage, removeKey, saveBudget, saveKey, saveStage } from "./ai";
import {
  mockAgentsQuality,
  mockAlerts,
  mockConversationRuns,
  mockLive,
  mockOverview,
  mockVersionsQuality,
} from "./reports";
import { getChatSettings, renameCompany, saveChatSettings } from "./settings";
import type { Period } from "@/features/reports/types";

type MockArgs = {
  method: string;
  path: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
};

const SESSION_KEY = "assessoria.mock.session";
const db = { conversations: seedConversations() };
/** Transferências diretas que ainda não tiveram mensagem: conversa → quem recebeu (a API deduz pelas mensagens). */
const pendingTransfers = new Map<string, string>();

// Latência simulada, desligada nos testes para eles rodarem rápido.
const delay = (ms: number) =>
  process.env.NODE_ENV === "test" ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

function currentUser() {
  const id = typeof window === "undefined" ? null : sessionStorage.getItem(SESSION_KEY);
  const user = mockUsers.find((u) => u.id === id);
  // Desativado no meio da sessão: o backend derruba a sessão na próxima requisição.
  if (!user || !user.active) throw new ApiError(401, { code: "unauthenticated" });
  return user;
}

function publicUser({ password: _p, active: _a, lastLoginAt: _l, createdAt: _c, ...rest }: (typeof mockUsers)[number]) {
  return rest;
}

function findConversation(list: ConversationDetail[], id: string) {
  const conversation = list.find((c) => c.id === id);
  if (!conversation) throw new ApiError(404, { code: "conversation_not_found" });
  return conversation;
}

function push(conversation: ConversationDetail, message: Omit<Message, "id" | "createdAt" | "media">) {
  const created: Message = { ...message, media: null, id: nextId("m"), createdAt: new Date().toISOString() };
  conversation.messages.push(created);
  conversation.lastMessage = created.text;
  conversation.lastMessageAt = created.createdAt;
}

/**
 * O que precisa da pessoa (igual à API): a fila para todos; das conversas dela, as que aguardam resposta
 * e as que outra pessoa acabou de transferir. Sem texto de mensagem nem nota do transbordo.
 */
function attention(user: { id: string; name: string }): Attention {
  const order = { queue: 0, awaiting_reply: 1, assigned: 2 } as const;
  const items: AttentionItem[] = [];
  for (const c of db.conversations) {
    const last = c.messages.at(-1);
    const base = {
      conversationId: c.id,
      contactName: c.contactName,
      channel: c.channel,
      handoff: c.handoff
        ? { origin: c.handoff.origin, reason: c.handoff.reason, requestedBy: c.handoff.requestedBy }
        : null,
    };
    if (c.mode === "queue") {
      items.push({ ...base, kind: "queue", since: c.handoff?.at ?? c.lastMessageAt });
    } else if (c.mode === "human" && c.assignee?.id === user.id && last) {
      if (last.author === "customer") {
        items.push({ ...base, kind: "awaiting_reply", since: last.createdAt });
      } else if (c.handoff && pendingTransfers.get(c.id) === user.id) {
        items.push({ ...base, kind: "assigned", since: c.handoff.at });
      }
    }
  }
  items.sort((a, b) => order[a.kind] - order[b.kind] || a.since.localeCompare(b.since));
  const count = (kind: AttentionItem["kind"]) => items.filter((i) => i.kind === kind).length;
  return { queue: count("queue"), awaitingReply: count("awaiting_reply"), assigned: count("assigned"), items };
}

/** Vai ao cliente, assinada pela pessoa, quando alguém da equipe assume (igual à API). */
function pushTakeOver(conversation: ConversationDetail, person: { id: string; name: string }) {
  const firstName = person.name.trim().split(/\s+/)[0] || "alguém da equipe";
  push(conversation, {
    author: "agent",
    text: `Oi! Aqui é ${firstName}, da equipe de atendimento. A partir de agora eu sigo com você por aqui.`,
    authorName: person.name,
    agentLabel: null,
  });
}

/** Limite de tentativas de login, como no FastAPI (decisão 0020): 5 erros no mesmo e-mail bloqueiam. */
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 60_000;
const loginFailures = new Map<string, { count: number; lockedUntil: number }>();

const clone = <T>(value: T): T => structuredClone(value);
const summary = ({ messages: _m, contactHandle: _h, ...rest }: ConversationDetail) => rest;

export async function mockRequest({ method, path, body, query }: MockArgs): Promise<unknown> {
  await delay(250);
  const route = `${method} ${path}`;

  // ---------- auth ----------
  if (route === "POST /auth/login") {
    const { email, password } = body as { email: string; password: string };
    const key = email.trim().toLowerCase();
    const attempts = loginFailures.get(key);
    if (attempts && attempts.lockedUntil > Date.now()) {
      throw new ApiError(429, {
        code: "too_many_login_attempts",
        message: "Muitas tentativas de entrar. Tente de novo em 1 minuto.",
        details: { retryAfter: Math.ceil((attempts.lockedUntil - Date.now()) / 1000) },
      });
    }
    const user = mockUsers.find((u) => u.email === key && u.password === password);
    if (!user) {
      const count = (attempts?.count ?? 0) + 1;
      loginFailures.set(key, { count, lockedUntil: count >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCK_MS : 0 });
      throw new ApiError(401, { code: "invalid_credentials", message: "E-mail ou senha incorretos." });
    }
    if (!user.active) {
      throw new ApiError(403, {
        code: "account_disabled",
        message: "Seu acesso foi desativado. Fale com o administrador da sua empresa.",
      });
    }
    loginFailures.delete(key);
    user.lastLoginAt = new Date().toISOString();
    sessionStorage.setItem(SESSION_KEY, user.id);
    return publicUser(user);
  }
  if (route === "POST /auth/logout") {
    sessionStorage.removeItem(SESSION_KEY);
    return undefined;
  }
  if (route === "GET /auth/me") return publicUser(currentUser());
  if (route === "POST /auth/password") {
    const user = currentUser();
    setOwnPassword(user, (body as { password: string }).password);
    return publicUser(user);
  }

  // ---------- configurações (só administrador) ----------
  if (route === "PATCH /company" || path.startsWith("/chat-settings")) {
    const user = currentUser();
    if (!can(user.role, "company:manage")) throw new ApiError(403, { code: "forbidden" });
    if (route === "PATCH /company") return renameCompany(body as { name: string });
    if (route === "GET /chat-settings") return getChatSettings();
    if (route === "PUT /chat-settings") return saveChatSettings(body as Parameters<typeof saveChatSettings>[0]);
  }

  // ---------- painel ----------
  if (route === "GET /reports/overview") {
    const user = currentUser();
    if (!can(user.role, "reports:view")) throw new ApiError(403, { code: "forbidden" });
    return mockOverview((query?.period as Period) ?? "7d");
  }
  if (route === "GET /reports/alerts") {
    const role = currentUser().role;
    const agents = can(role, "agents:manage");
    const usage = can(role, "usage:view");
    if (!agents && !usage) throw new ApiError(403, { code: "forbidden" });
    return mockAlerts({ agents, usage });
  }
  if (route === "GET /reports/versions") {
    if (!can(currentUser().role, "agents:manage")) throw new ApiError(403, { code: "forbidden" });
    return mockVersionsQuality();
  }
  if (route === "GET /reports/agents") {
    const user = currentUser();
    if (!can(user.role, "agents:manage")) throw new ApiError(403, { code: "forbidden" });
    return mockAgentsQuality((query?.period as Period) ?? "7d");
  }
  const runs = path.match(/^\/reports\/conversations\/([^/]+)\/runs$/);
  if (runs && method === "GET") {
    const user = currentUser();
    if (!can(user.role, "agents:manage")) throw new ApiError(403, { code: "forbidden" });
    if (!db.conversations.some((c) => c.id === runs[1])) {
      throw new ApiError(404, { code: "conversation_not_found", message: "Conversa não encontrada." });
    }
    return mockConversationRuns(runs[1]);
  }
  if (route === "GET /reports/live") {
    const user = currentUser();
    if (!can(user.role, "reports:view")) throw new ApiError(403, { code: "forbidden" });
    return mockLive(db.conversations);
  }

  // ---------- agentes ----------
  if (path.startsWith("/agents")) {
    const user = currentUser();
    // Simulador: todos que testam agentes. Configuração: administrador e gerente.
    if (route === "POST /agents/test") {
      return runTest(body as Parameters<typeof runTest>[0]);
    }
    if (!can(user.role, "agents:manage")) throw new ApiError(403, { code: "forbidden" });
    const draft = (body as { draftRevision?: string } | undefined)?.draftRevision;
    if (route === "GET /agents") return getConfig();
    if (route === "PUT /agents/router") return saveRouter(body as Parameters<typeof saveRouter>[0], user.name);
    if (route === "POST /agents/specialists") {
      return createSpecialist(body as Parameters<typeof createSpecialist>[0], user.name);
    }
    if (route === "POST /agents/publish") return publish(user.name, draft);
    if (route === "POST /agents/suggest") return suggest(body as Parameters<typeof suggest>[0]);
    if (route === "GET /agents/presence") return listPresence(user.id);
    if (route === "POST /agents/presence") return touchPresence((body as { target: string }).target, user);
    const leaving = path.match(/^\/agents\/presence\/([^/]+)$/);
    if (leaving && method === "DELETE") return leavePresence(leaving[1], user.id);
    const spec = path.match(/^\/agents\/specialists\/([^/]+)$/);
    if (spec && method === "PUT") {
      return saveSpecialist(spec[1], body as Parameters<typeof saveSpecialist>[1], user.name);
    }
    if (spec && method === "DELETE") {
      const revision = query?.revision === undefined ? undefined : Number(query.revision);
      return removeSpecialist(spec[1], revision, user.name);
    }
    const keep = path.match(/^\/agents\/specialists\/([^/]+)\/keep$/);
    if (keep && method === "POST") return keepSpecialist(keep[1], user.name);
    if (route === "POST /agents/discard") return discardChanges(user.name, draft);
    if (route === "GET /agents/versions") return listVersions();
    const version = path.match(/^\/agents\/versions\/(\d+)(\/restore)?$/);
    if (version && method === "GET" && !version[2]) return getVersion(Number(version[1]));
    if (version && method === "POST" && version[2]) return restoreVersion(Number(version[1]), user.name, draft);
  }

  // ---------- conhecimento ----------
  if (path.startsWith("/knowledge-bases") || path.startsWith("/documents")) {
    const user = currentUser();
    // Mesma regra do backend: todos consultam, só administrador e gerente alteram.
    if (!can(user.role, method === "GET" ? "knowledge:view" : "knowledge:manage")) {
      throw new ApiError(403, { code: "forbidden" });
    }

    if (route === "GET /knowledge-bases") return listBases();
    if (route === "POST /knowledge-bases") return createBase(body as Parameters<typeof createBase>[0]);
    if (route === "GET /documents") return listDocuments(query?.baseId ? String(query.baseId) : undefined);
    if (route === "POST /documents") return uploadDocument(body as FormData, user.name);
    if (route === "POST /documents/text") {
      return createTextDocument(body as Parameters<typeof createTextDocument>[0], user.name);
    }
    const doc = path.match(/^\/documents\/([^/]+)(\/reprocess)?$/);
    if (doc && method === "PATCH" && !doc[2]) {
      return patchDocument(doc[1], body as Parameters<typeof patchDocument>[1], user.name);
    }
    if (doc && method === "POST" && doc[2]) return reprocessDocument(doc[1], user.name);
  }

  // ---------- canais ----------
  if (path.startsWith("/channels")) {
    const user = currentUser();
    // Mesma regra do backend: canais são do administrador.
    if (!can(user.role, "channels:manage")) throw new ApiError(403, { code: "forbidden" });
    if (route === "GET /channels") return getChannels();
    if (route === "GET /channels/events") return listEvents(Number(query?.limit ?? 20));
    if (route === "POST /channels/telegram/validate") return validateTelegram(body as { token: string });
    if (route === "POST /channels/telegram") return connectTelegram(body as { token: string });
    if (route === "POST /channels/whatsapp") return saveTwilio(body as Parameters<typeof saveTwilio>[0]);
    if (route === "POST /channels/whatsapp/verify") return verifyWhatsapp();
    const ch = path.match(/^\/channels\/(telegram|whatsapp)(\/test)?$/);
    if (ch && method === "POST" && ch[2]) return sendTest(ch[1] as "telegram" | "whatsapp");
    if (ch && method === "DELETE" && !ch[2]) return disconnect(ch[1] as "telegram" | "whatsapp");
  }

  // ---------- inteligência artificial (só administrador) ----------
  if (path.startsWith("/ai/")) {
    const user = currentUser();
    if (!can(user.role, "usage:view")) throw new ApiError(403, { code: "forbidden" });
    if (route === "GET /ai/config") return getAiConfig();
    if (route === "GET /ai/usage") return getUsage((query?.period as Parameters<typeof getUsage>[0]) ?? "month");
    if (route === "PUT /ai/budget") return saveBudget(body as Parameters<typeof saveBudget>[0]);
    const prov = path.match(/^\/ai\/providers\/(openai|gemini|anthropic)$/);
    if (prov && method === "PUT") return saveKey(prov[1] as "openai", body as { key: string });
    if (prov && method === "DELETE") return removeKey(prov[1] as "openai");
    const stage = path.match(/^\/ai\/stages\/(router|specialists|embeddings|ocr|audio)$/);
    if (stage && method === "PUT") return saveStage(stage[1] as "router", body as Parameters<typeof saveStage>[1]);
  }

  // ---------- equipe ----------
  if (path.startsWith("/team/members")) {
    const user = currentUser();
    if (!can(user.role, "team:manage")) throw new ApiError(403, { code: "forbidden" });
    if (route === "GET /team/members") return listMembers();
    if (route === "POST /team/members") return createMember(body as Parameters<typeof createMember>[0], user);
    const m = path.match(/^\/team\/members\/([^/]+)(\/reset-password)?$/);
    if (m && method === "PATCH" && !m[2]) {
      const member = updateMember(m[1], body as Parameters<typeof updateMember>[1], user);
      // Quem perde o acesso devolve as conversas para a fila.
      if (member.status === "disabled") {
        for (const c of db.conversations) {
          if (c.assignee?.id === member.id && c.mode === "human") {
            c.mode = "queue";
            c.assignee = null;
            push(c, {
              author: "system",
              text: `Voltou para a fila: o acesso de ${member.name} foi desativado`,
              authorName: null,
              agentLabel: null,
            });
          }
        }
      }
      return member;
    }
    if (m && method === "POST" && m[2]) {
      return resetMemberPassword(m[1], (body as { temporaryPassword: string }).temporaryPassword, user);
    }
  }
  if (route === "GET /team/assignees") {
    currentUser();
    return activeAssignees();
  }

  // ---------- conversas ----------
  if (route === "GET /conversations") {
    const user = currentUser();
    const filter = String(query?.filter ?? "all");
    const canSeeAll = user.role !== "agent";
    const visible = db.conversations.filter((c) => {
      // Funcionário vê a fila e o que está com ele.
      if (!canSeeAll && !(c.mode === "queue" || c.assignee?.id === user.id)) return false;
      if (filter === "queue") return c.mode === "queue";
      if (filter === "mine") return c.assignee?.id === user.id;
      if (filter === "bot") return c.mode === "bot";
      return true;
    });
    return clone(visible.map(summary)).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  if (route === "GET /conversations/attention") {
    return clone(attention(currentUser()));
  }

  const match = path.match(/^\/conversations\/([^/]+)(?:\/([a-z-]+))?$/);
  if (match) {
    const [, id, action] = match;
    const user = currentUser();
    const conversation = findConversation(db.conversations, id);

    if (method === "GET" && !action) return clone(conversation);

    if (method === "POST" && action === "handoff") {
      if (conversation.mode !== "bot")
        throw new ApiError(409, { code: "invalid_state", message: "A conversa já está com a equipe." });
      const input = body as HandoffInput;
      // Mesma regra do backend: "Regra de encaminhamento" e "Tentativa de manipulação" são só do automático.
      if (["rule", "security"].includes(input.reason as string))
        throw new ApiError(422, { code: "invalid_reason", message: "Escolha outro motivo." });
      const assignee =
        input.assignTo === "queue"
          ? null
          : input.assignTo === "me"
            ? { id: user.id, name: user.name }
            : (activeAssignees().find((a) => a.id === input.assignTo) ?? null);
      conversation.mode = assignee ? "human" : "queue";
      conversation.assignee = assignee;
      conversation.handoff = {
        origin: "manual",
        reason: input.reason,
        note: input.note || null,
        requestedBy: user.name,
        at: new Date().toISOString(),
      };
      push(conversation, {
        author: "system",
        text: `Transferida por ${user.name} · ${handoffReasonLabels[input.reason].toLowerCase()}${input.note ? ` · “${input.note}”` : ""}`,
        authorName: null,
        agentLabel: null,
      });
      if (input.notifyCustomer) {
        push(conversation, {
          author: "bot",
          text: "Vou te passar para alguém da nossa equipe, já te respondem por aqui.",
          authorName: null,
          agentLabel: "Mensagem automática",
        });
      }
      if (assignee) pushTakeOver(conversation, assignee);
      if (assignee && assignee.id !== user.id) pendingTransfers.set(conversation.id, assignee.id);
      return clone(conversation);
    }

    if (method === "POST" && action === "take-over") {
      if (conversation.mode !== "queue")
        throw new ApiError(409, { code: "invalid_state", message: "Esta conversa não está na fila." });
      conversation.mode = "human";
      conversation.assignee = { id: user.id, name: user.name };
      push(conversation, {
        author: "system",
        text: `${user.name} assumiu a conversa`,
        authorName: null,
        agentLabel: null,
      });
      pushTakeOver(conversation, user);
      return clone(conversation);
    }

    if (method === "POST" && action === "return-to-bot") {
      conversation.mode = "bot";
      conversation.assignee = null;
      pendingTransfers.delete(conversation.id);
      push(conversation, { author: "system", text: "Conversa devolvida ao bot", authorName: null, agentLabel: null });
      const assistant = getChatSettings().assistantName.trim();
      push(conversation, {
        author: "bot",
        text: assistant
          ? `Opa, ${assistant} de volta por aqui! Vamos lá: no que mais posso te ajudar?`
          : "Opa, voltei por aqui! Vamos lá: no que mais posso te ajudar?",
        authorName: null,
        agentLabel: "Mensagem automática",
      });
      return clone(conversation);
    }

    if (method === "POST" && action === "messages") {
      if (conversation.mode !== "human" || conversation.assignee?.id !== user.id) {
        throw new ApiError(409, { code: "not_assigned", message: "Assuma a conversa antes de responder." });
      }
      pendingTransfers.delete(conversation.id);
      push(conversation, {
        author: "agent",
        text: (body as { text: string }).text,
        authorName: user.name,
        agentLabel: null,
      });
      return clone(conversation);
    }
  }

  throw new ApiError(404, { code: "mock_route_not_found", message: `Rota simulada não existe: ${route}` });
}
