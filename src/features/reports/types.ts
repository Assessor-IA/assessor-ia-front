import { z } from "zod";

import { channelSchema, handoffReasonSchema } from "@/features/conversations/types";

/** Contratos do painel. Alinhados com o módulo reports do FastAPI. */

export const periodSchema = z.enum(["today", "7d", "30d"]);
export type Period = z.infer<typeof periodSchema>;

/** Valor do período atual e do período anterior de mesmo tamanho, para a variação. */
const metric = z.object({ value: z.number(), previous: z.number() });

export const overviewSchema = z.object({
  period: periodSchema,
  generatedAt: z.iso.datetime(),
  kpis: z.object({
    conversations: metric,
    /** 0 a 1: conversas encerradas sem transbordo. */
    botResolutionRate: metric,
    handoffs: metric.extend({ auto: z.number(), manual: z.number() }),
    /** Mediana entre entrar na fila e alguém assumir, em segundos. */
    medianTimeToAssumeSec: metric,
    /** p95 da primeira resposta do bot, em milissegundos. */
    p95FirstResponseMs: metric,
    /** Execuções do agente que terminaram em erro (ferramenta, tempo ou limite de etapas). */
    failedRuns: metric,
  }),
  /** Uma linha por dia (ou por hora, quando o período é "today"). */
  timeline: z.array(z.object({ label: z.string(), botResolved: z.number(), handedOff: z.number() })),
  handoffReasons: z.array(z.object({ reason: handoffReasonSchema, auto: z.number(), manual: z.number() })),
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      version: z.string(),
      conversations: z.number(),
      resolutionRate: z.number(),
      p50LatencyMs: z.number(),
      p95LatencyMs: z.number(),
      failures: z.number(),
      tokens: z.number(),
    }),
  ),
  knowledge: z.object({
    topDocuments: z.array(z.object({ id: z.string(), title: z.string(), base: z.string(), citations: z.number() })),
    /** Perguntas em que o bot não achou base e transferiu. São as lacunas do conhecimento. */
    unanswered: z.array(z.object({ question: z.string(), count: z.number(), lastAt: z.iso.datetime() })),
  }),
  channels: z.array(z.object({ channel: channelSchema, conversations: z.number(), errors: z.number() })),
});

export const liveSchema = z.object({
  inQueue: z.number(),
  inProgress: z.number(),
  botActive: z.number(),
  longestWaitSec: z.number(),
  updatedAt: z.iso.datetime(),
});

// ---------- raio-x de uma resposta do bot (decisão 0023 do backend) ----------

/** Só metadados: nada do texto do cliente nem dos trechos dos documentos. */
export const runInsightSchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  /** Versão dos agentes que estava no ar. */
  version: z.number().int().nullable(),
  outcome: z.string(),
  /** Por que passou para a equipe (código), quando passou. */
  handoff: z.string().nullable(),
  intents: z.array(
    z.object({ agentId: z.string(), agentName: z.string(), confidence: z.number(), selected: z.boolean() }),
  ),
  latencyMs: z.number(),
  error: z.string().nullable(),
  /** `title` null: o documento foi apagado depois do atendimento. */
  documents: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable(),
      base: z.string().nullable(),
      baseId: z.string().nullable(),
    }),
  ),
  calls: z.array(
    z.object({
      stage: z.string(),
      /** Molde de prompt, "recepcao@abc123def456". */
      prompt: z.string().nullable(),
      agentId: z.string().nullable(),
      provider: z.string(),
      modelId: z.string(),
      inputTokens: z.number(),
      outputTokens: z.number(),
      latencyMs: z.number(),
      costBrl: z.number(),
      isFallback: z.boolean(),
      error: z.string().nullable(),
    }),
  ),
  costBrl: z.number(),
  tokens: z.number(),
});

export type RunInsight = z.infer<typeof runInsightSchema>;

// ---------- qualidade por assistente, na tela de Agentes ----------

const handoffCountSchema = z.object({ reason: z.string(), count: z.number().int() });

export const agentsQualitySchema = z.object({
  period: periodSchema,
  generatedAt: z.iso.datetime(),
  /** Versão no ar (0: nada publicado). */
  version: z.number().int(),
  runs: z.number().int(),
  costBrl: z.number(),
  /** Abaixo disso a taxa de um assistente ainda diz pouco. */
  minRuns: z.number().int(),
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      /** Ativo na versão no ar. false: saiu ou foi desativado, mas atendeu no período. */
      live: z.boolean(),
      runs: z.number().int(),
      previousRuns: z.number().int(),
      conversations: z.number().int(),
      /** 0 a 1: respondeu sem passar para a equipe. */
      resolutionRate: z.number(),
      previousResolutionRate: z.number().nullable(),
      handoffs: z.array(handoffCountSchema),
      p50LatencyMs: z.number(),
      p95LatencyMs: z.number(),
      failures: z.number().int(),
      costBrl: z.number(),
      costPerRun: z.number(),
    }),
  ),
  /** O que a Recepção resolveu sozinha, e o custo das etapas em comum (Recepção, busca, junta, revisão). */
  reception: z.object({
    runs: z.number().int(),
    greeted: z.number().int(),
    handoffs: z.array(handoffCountSchema),
    costBrl: z.number(),
  }),
});

export type AgentsQuality = z.infer<typeof agentsQualitySchema>;

// ---------- números de cada versão, no histórico ----------

export const versionQualitySchema = z.object({
  version: z.number().int(),
  runs: z.number().int(),
  resolutionRate: z.number(),
  handoffs: z.array(handoffCountSchema),
  p50LatencyMs: z.number(),
  p95LatencyMs: z.number(),
  failures: z.number().int(),
  costBrl: z.number(),
  costPerRun: z.number(),
  /** Tem atendimentos suficientes para comparar com outra versão. */
  enough: z.boolean(),
  /** Pontos de resolução em relação à versão anterior; null se uma das duas não tem atendimentos suficientes. */
  resolutionChange: z.number().nullable(),
});

export type VersionQuality = z.infer<typeof versionQualitySchema>;

// ---------- avisos ----------

/** Algo fora do normal. Só números; o texto é escrito na tela, por código. */
export const alertSchema = z.object({
  code: z.string(),
  severity: z.enum(["critical", "warning"]),
  /** Estável enquanto for o mesmo problema: serve para lembrar que a pessoa dispensou. */
  id: z.string(),
  count: z.number().nullable(),
  total: z.number().nullable(),
  p95LatencyMs: z.number().nullable(),
  version: z.number().nullable(),
  previousVersion: z.number().nullable(),
  changePts: z.number().nullable(),
  spentBrl: z.number().nullable(),
  limitBrl: z.number().nullable(),
  projectedBrl: z.number().nullable(),
  onLimit: z.string().nullable(),
});

export type Alert = z.infer<typeof alertSchema>;
export type Overview = z.infer<typeof overviewSchema>;
export type Live = z.infer<typeof liveSchema>;
