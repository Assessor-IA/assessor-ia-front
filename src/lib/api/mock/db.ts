/**
 * Banco em memória da API simulada. Só existe com NEXT_PUBLIC_API_MOCK=true.
 * Dados sintéticos de uma empresa, no mesmo formato que o FastAPI vai devolver.
 */
import type { Company, SessionUser } from "@/features/auth/types";
import type { ConversationDetail } from "@/features/conversations/types";

const minutesAgo = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

export const mockCompany: Company = {
  id: "c_aurora",
  name: "Aurora Calçados",
  segment: "varejo",
  timezone: "America/Sao_Paulo",
};

/** Usuário do banco simulado: o da sessão mais o que só o servidor guarda. */
export type MockUser = SessionUser & {
  password: string;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

const daysAgo = (days: number) => minutesAgo(days * 24 * 60);
const user = (u: Omit<MockUser, "company">): MockUser => ({ ...u, company: mockCompany });

export const mockUsers: MockUser[] = [
  // Dono da plataforma: acesso total, inclusive custo e configuração de IA e canais.
  user({
    id: "u_italo",
    name: "Ítalo Guglielmini",
    email: "admin@assessoria.example",
    password: "demoAdmin",
    role: "admin",
    mustChangePassword: false,
    active: true,
    lastLoginAt: minutesAgo(30),
    createdAt: daysAgo(120),
  }),
  // Dona da Aurora: gerente (Painel, Conversas, Conhecimento, Agentes e Equipe).
  user({
    id: "u_marina",
    name: "Marina Souza",
    email: "marina@auroracalcados.com.br",
    password: "demo",
    role: "manager",
    mustChangePassword: false,
    active: true,
    lastLoginAt: minutesAgo(5),
    createdAt: daysAgo(90),
  }),
  user({
    id: "u_bianca",
    name: "Bianca Rocha",
    email: "bianca@auroracalcados.com.br",
    password: "demo",
    role: "manager",
    mustChangePassword: false,
    active: true,
    lastLoginAt: minutesAgo(80),
    createdAt: daysAgo(60),
  }),
  user({
    id: "u_carlos",
    name: "Carlos Nunes",
    email: "carlos@auroracalcados.com.br",
    password: "demo",
    role: "agent",
    mustChangePassword: false,
    active: true,
    lastLoginAt: daysAgo(1),
    createdAt: daysAgo(45),
  }),
  // Cadastrado e ainda sem primeiro acesso: entra com a senha provisória e cai na troca de senha.
  user({
    id: "u_diego",
    name: "Diego Alves",
    email: "diego@auroracalcados.com.br",
    password: "vemo-4827-tasu",
    role: "agent",
    mustChangePassword: true,
    active: true,
    lastLoginAt: null,
    createdAt: daysAgo(1),
  }),
  user({
    id: "u_paula",
    name: "Paula Teixeira",
    email: "paula@auroracalcados.com.br",
    password: "demo",
    role: "agent",
    mustChangePassword: false,
    active: false,
    lastLoginAt: daysAgo(40),
    createdAt: daysAgo(120),
  }),
];

/** Quem pode receber uma conversa transferida: só quem tem acesso. */
export const activeAssignees = () => mockUsers.filter((u) => u.active).map(({ id, name }) => ({ id, name }));

function conversation(c: Omit<ConversationDetail, "lastMessage" | "lastMessageAt">): ConversationDetail {
  const last = c.messages[c.messages.length - 1];
  return { ...c, lastMessage: last?.text ?? "", lastMessageAt: last?.createdAt ?? minutesAgo(0) };
}

let seq = 100;
export const nextId = (prefix: string) => `${prefix}_${++seq}`;

export function seedConversations(): ConversationDetail[] {
  return [
    conversation({
      id: "c_joao",
      contactName: "João Pedro",
      contactHandle: "@joaopedro",
      channel: "telegram",
      mode: "bot",
      assignee: null,
      handoff: null,
      messages: [
        {
          id: "m1",
          author: "customer",
          text: "Oi, o tênis Trilha Pro que comprei veio com a sola descolando.",
          createdAt: minutesAgo(9),
          authorName: null,
          agentLabel: null,
          media: null,
        },
        {
          id: "m2",
          author: "bot",
          text: "Que pena, João! Posso te ajudar com a troca. Pode me passar o número do pedido?",
          createdAt: minutesAgo(8),
          authorName: null,
          agentLabel: "Vendas v3",
          media: null,
          runId: "r_joao_1",
        },
        {
          id: "m3",
          author: "customer",
          text: "Já mandei o número três vezes e ninguém resolve. Quero meu dinheiro de volta.",
          createdAt: minutesAgo(5),
          authorName: null,
          agentLabel: null,
          media: null,
        },
        {
          id: "m4",
          author: "bot",
          text: "Entendo, João. Para seguir com o reembolso, preciso confirmar o número do pedido.",
          createdAt: minutesAgo(5),
          authorName: null,
          agentLabel: "Vendas v3",
          media: null,
          runId: "r_joao_2",
        },
      ],
    }),
    conversation({
      id: "c_larissa",
      contactName: "Larissa Costa",
      contactHandle: "+55 83 •••• 4471",
      channel: "whatsapp",
      mode: "queue",
      assignee: null,
      handoff: {
        origin: "auto",
        reason: "system_action",
        note: "O agente não tem ferramenta para consultar pedidos.",
        requestedBy: null,
        at: minutesAgo(12),
      },
      messages: [
        {
          id: "m1",
          author: "customer",
          text: "Oi! Comprei a sandália Brisa 37 no pedido 1187 e ficou pequena. Quero trocar pelo 38.",
          createdAt: minutesAgo(14),
          authorName: null,
          agentLabel: null,
          media: null,
        },
        {
          id: "m2",
          author: "bot",
          text: "Claro, Larissa! A primeira troca de tamanho é gratuita em até 30 dias. Vou chamar alguém da equipe para gerar sua etiqueta.",
          createdAt: minutesAgo(13),
          authorName: null,
          agentLabel: "Vendas v3",
          media: null,
          runId: "r_larissa_1",
        },
        {
          id: "m3",
          author: "system",
          text: "Transbordo automático · precisa de ação no sistema",
          createdAt: minutesAgo(12),
          authorName: null,
          agentLabel: null,
          media: null,
        },
        {
          id: "m4",
          author: "customer",
          text: "Tudo bem, obrigada!",
          createdAt: minutesAgo(11),
          authorName: null,
          agentLabel: null,
          media: { kind: "audio", sizeBytes: 9_600, durationSeconds: 3, transcribed: true },
        },
      ],
    }),
    conversation({
      id: "c_rafael",
      contactName: "Rafael Melo",
      contactHandle: "+55 83 •••• 1290",
      channel: "whatsapp",
      mode: "human",
      assignee: { id: "u_carlos", name: "Carlos Nunes" },
      handoff: { origin: "manual", reason: "complaint", note: null, requestedBy: "Marina Souza", at: minutesAgo(40) },
      messages: [
        {
          id: "m1",
          author: "customer",
          text: "Minha bota chegou com a caixa amassada.",
          createdAt: minutesAgo(45),
          authorName: null,
          agentLabel: null,
          media: null,
        },
        // Foto da caixa: não é baixada nem mostrada (decisão 0017 do backend); fica o marcador e o aviso.
        {
          id: "m1b",
          author: "customer",
          text: "[o cliente enviou uma imagem, que não é lida por segurança]",
          createdAt: minutesAgo(44),
          authorName: null,
          agentLabel: null,
          media: { kind: "image", sizeBytes: 184_320, durationSeconds: null, transcribed: false },
        },
        {
          id: "m1c",
          author: "bot",
          text: "Por segurança, não recebemos fotos nem arquivos por aqui, e nunca envie documentos pessoais. Pode escrever ou mandar um áudio com a sua dúvida?",
          createdAt: minutesAgo(44),
          authorName: null,
          agentLabel: "Aviso de segurança",
          media: null,
        },
        {
          id: "m2",
          author: "agent",
          text: "Oi, Rafael! Já gerei a etiqueta de troca e te mandei por aqui.",
          createdAt: minutesAgo(30),
          authorName: "Carlos Nunes",
          agentLabel: null,
          media: null,
        },
      ],
    }),
  ];
}
