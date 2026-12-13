/**
 * Números sintéticos do painel para a API simulada.
 * Determinísticos por período, para a tela não mudar a cada recarga.
 */
import type { ConversationDetail } from "@/features/conversations/types";
import type {
  AgentsQuality,
  Alert,
  Live,
  Overview,
  Period,
  RunInsight,
  VersionQuality,
} from "@/features/reports/types";

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

function timeline(period: Period, rand: () => number): Overview["timeline"] {
  if (period === "today") {
    return Array.from({ length: 12 }, (_, i) => {
      const hour = 8 + i;
      const peak = hour >= 10 && hour <= 16 ? 1.6 : 0.8;
      const total = Math.round((6 + rand() * 8) * peak);
      const handedOff = Math.round(total * (0.18 + rand() * 0.15));
      return { label: `${hour}h`, botResolved: total - handedOff, handedOff };
    });
  }
  const days = period === "7d" ? 7 : 30;
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.now() - (days - 1 - i) * 86_400_000);
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const total = Math.round((weekend ? 18 : 42) + rand() * 22);
    const handedOff = Math.round(total * (0.17 + rand() * 0.14));
    const label = days === 7 ? weekday.format(date).replace(".", "") : dayMonth.format(date);
    return { label, botResolved: total - handedOff, handedOff };
  });
}

export function mockOverview(period: Period): Overview {
  const rand = seeded(period === "today" ? 11 : period === "7d" ? 7 : 30);
  const scale = period === "today" ? 0.15 : period === "7d" ? 1 : 4.2;
  const line = timeline(period, rand);
  const conversations = line.reduce((n, d) => n + d.botResolved + d.handedOff, 0);
  const handoffs = line.reduce((n, d) => n + d.handedOff, 0);
  const auto = Math.round(handoffs * 0.62);
  const s = (n: number) => Math.max(0, Math.round(n * scale));

  const reasons: Overview["handoffReasons"] = [
    { reason: "no_answer", auto: Math.round(auto * 0.33), manual: s(4) },
    { reason: "system_action", auto: Math.round(auto * 0.3), manual: s(3) },
    { reason: "customer_requested", auto: Math.round(auto * 0.22), manual: s(2) },
    { reason: "complaint", auto: Math.round(auto * 0.1), manual: s(9) },
    { reason: "negotiation", auto: 0, manual: s(5) },
    // Regras de encaminhamento da empresa: só o atendimento automático usa.
    { reason: "rule", auto: Math.round(auto * 0.05), manual: 0 },
    { reason: "other", auto: 0, manual: s(2) },
  ];
  const manual = reasons.reduce((n, r) => n + r.manual, 0);

  return {
    period,
    generatedAt: new Date(Date.now() - 45_000).toISOString(),
    kpis: {
      conversations: { value: conversations, previous: Math.round(conversations * 0.88) },
      botResolutionRate: { value: 1 - handoffs / conversations, previous: 0.7 },
      handoffs: { value: auto + manual, previous: Math.round((auto + manual) * 1.08), auto, manual },
      medianTimeToAssumeSec: { value: 162, previous: 214 },
      p95FirstResponseMs: { value: 4200, previous: 4900 },
      failedRuns: { value: s(3), previous: s(5) },
    },
    timeline: line,
    handoffReasons: reasons,
    agents: [
      {
        id: "a_vendas",
        name: "Vendas",
        version: "v3",
        conversations: Math.round(conversations * 0.71),
        resolutionRate: 0.76,
        p50LatencyMs: 2300,
        p95LatencyMs: 4400,
        failures: s(2),
        tokens: s(412_000),
      },
      {
        id: "a_produtos",
        name: "Produtos",
        version: "v2",
        conversations: Math.round(conversations * 0.43),
        resolutionRate: 0.81,
        p50LatencyMs: 1800,
        p95LatencyMs: 3600,
        failures: s(1),
        tokens: s(268_000),
      },
      {
        id: "a_posvenda",
        name: "Pós-venda",
        version: "v1",
        conversations: Math.round(conversations * 0.17),
        resolutionRate: 0.58,
        p50LatencyMs: 2900,
        p95LatencyMs: 6100,
        failures: 0,
        tokens: s(119_000),
      },
    ],
    knowledge: {
      topDocuments: [
        { id: "d1", title: "Política de trocas.pdf", base: "Políticas de troca", citations: s(96) },
        { id: "d2", title: "Guia de numeração.pdf", base: "Manual de produtos", citations: s(71) },
        { id: "d3", title: "Frete grátis Nordeste", base: "Promoções", citations: s(44) },
        { id: "d4", title: "Prazos de entrega", base: "Entregas e frete", citations: s(32) },
        { id: "d5", title: "Garantia de fábrica.pdf", base: "Garantia e assistência", citations: s(12) },
      ],
      unanswered: [
        {
          question: "Vocês parcelam em quantas vezes sem juros?",
          count: s(14) || 1,
          lastAt: new Date(Date.now() - 25 * 60_000).toISOString(),
        },
        {
          question: "Tem loja física em Campina Grande?",
          count: s(9) || 1,
          lastAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
        },
        {
          question: "Posso retirar o pedido na loja?",
          count: s(7) || 1,
          lastAt: new Date(Date.now() - 26 * 3_600_000).toISOString(),
        },
        {
          question: "A bota Serra é impermeável mesmo na chuva forte?",
          count: s(4) || 1,
          lastAt: new Date(Date.now() - 50 * 3_600_000).toISOString(),
        },
      ],
    },
    channels: [
      { channel: "whatsapp", conversations: Math.round(conversations * 0.58), errors: s(3) },
      { channel: "telegram", conversations: Math.round(conversations * 0.34), errors: 0 },
      { channel: "internal", conversations: Math.round(conversations * 0.08), errors: 0 },
    ],
  };
}

/** A fila "agora" vem do estado real das conversas simuladas, então reage aos transbordos feitos na tela. */
export function mockLive(conversations: ConversationDetail[]): Live {
  const queue = conversations.filter((c) => c.mode === "queue");
  const longest = queue.reduce((max, c) => {
    const since = c.handoff ? Date.now() - new Date(c.handoff.at).getTime() : 0;
    return Math.max(max, since);
  }, 0);
  return {
    inQueue: queue.length,
    inProgress: conversations.filter((c) => c.mode === "human").length,
    botActive: conversations.filter((c) => c.mode === "bot").length,
    longestWaitSec: Math.round(longest / 1000),
    updatedAt: new Date().toISOString(),
  };
}

// ---------- raio-x das respostas do bot ----------

type Call = RunInsight["calls"][number];

const call = (stage: string, prompt: string | null, latencyMs: number, costBrl: number, extra: Partial<Call> = {}) => ({
  stage,
  prompt,
  agentId: null,
  provider: "anthropic",
  modelId: stage === "router" ? "claude-haiku-5-5" : "claude-sonnet-5-5",
  inputTokens: stage === "router" ? 1_400 : 3_200,
  outputTokens: stage === "router" ? 90 : 260,
  latencyMs,
  costBrl,
  isFallback: false,
  error: null,
  ...extra,
});

function insight(id: string, minutesAgo: number, fields: Partial<RunInsight> & Pick<RunInsight, "calls">): RunInsight {
  const calls = fields.calls;
  return {
    id,
    createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    version: 3,
    outcome: "answered",
    handoff: null,
    intents: [],
    latencyMs: calls.reduce((total, c) => total + c.latencyMs, 0),
    error: null,
    documents: [],
    costBrl: calls.reduce((total, c) => total + c.costBrl, 0),
    tokens: calls.reduce((total, c) => total + c.inputTokens + c.outputTokens, 0),
    ...fields,
  };
}

/** Raio-x das conversas de demonstração, pelo `runId` das respostas do bot em `db.ts`. */
const RUNS: Record<string, RunInsight[]> = {
  c_joao: [
    insight("r_joao_1", 8, {
      outcome: "asked",
      intents: [
        { agentId: "a_trocas", agentName: "Trocas e devoluções", confidence: 0.91, selected: true },
        { agentId: "a_vendas", agentName: "Vendas", confidence: 0.22, selected: false },
      ],
      documents: [{ id: "d_trocas", title: "Política de trocas.pdf", base: "Políticas de troca", baseId: "b_trocas" }],
      calls: [
        call("router", "recepcao@684c3e4fa181", 620, 0.004),
        call("embeddings", null, 140, 0.0001, { provider: "gemini", modelId: "gemini-embedding-2", outputTokens: 0 }),
        call("specialists", "assistente@931af9061991", 1_850, 0.021, { agentId: "a_trocas" }),
      ],
    }),
    insight("r_joao_2", 5, {
      intents: [{ agentId: "a_trocas", agentName: "Trocas e devoluções", confidence: 0.88, selected: true }],
      documents: [
        { id: "d_trocas", title: "Política de trocas.pdf", base: "Políticas de troca", baseId: "b_trocas" },
        { id: "d_antigo", title: null, base: null, baseId: null },
      ],
      calls: [
        call("router", "recepcao@684c3e4fa181", 580, 0.004),
        call("embeddings", null, 120, 0.0001, { provider: "gemini", modelId: "gemini-embedding-2", outputTokens: 0 }),
        call("specialists", "assistente@931af9061991", 4_900, 0.024, {
          agentId: "a_trocas",
          provider: "openai",
          modelId: "gpt-5.4-mini",
          isFallback: true,
        }),
        call("specialists", "revisao@8b9183aee6b5", 900, 0.006),
      ],
    }),
  ],
  c_larissa: [
    insight("r_larissa_1", 13, {
      outcome: "handoff",
      handoff: "specialist_asked",
      intents: [{ agentId: "a_trocas", agentName: "Trocas e devoluções", confidence: 0.94, selected: true }],
      documents: [
        {
          id: "d_resumo_trocas",
          title: "Resumo de trocas e devoluções",
          base: "Políticas de troca",
          baseId: "b_trocas",
        },
      ],
      calls: [
        call("router", "recepcao@684c3e4fa181", 540, 0.004),
        call("specialists", "assistente@931af9061991", 2_100, 0.019, { agentId: "a_trocas" }),
      ],
    }),
  ],
};

export function mockConversationRuns(conversationId: string): RunInsight[] {
  return structuredClone(RUNS[conversationId] ?? []);
}

// ---------- qualidade por assistente ----------

/** Números da tela de Agentes, proporcionais ao período e sem mudar a cada recarga. */
export function mockAgentsQuality(period: Period): AgentsQuality {
  const scale = period === "today" ? 0.12 : period === "7d" ? 1 : 4.2;
  const runs = (n: number) => Math.max(1, Math.round(n * scale));
  const vendas = runs(212);
  const trocas = period === "today" ? 6 : runs(96);
  const agents: AgentsQuality["agents"] = [
    {
      id: "a_vendas",
      name: "Vendas",
      live: true,
      runs: vendas,
      previousRuns: runs(190),
      conversations: Math.round(vendas * 0.62),
      resolutionRate: 0.86,
      previousResolutionRate: 0.81,
      handoffs: [
        { reason: "no_answer", count: Math.round(vendas * 0.09) },
        { reason: "customer_asked", count: Math.round(vendas * 0.05) },
      ],
      p50LatencyMs: 2_350,
      p95LatencyMs: 6_900,
      failures: period === "today" ? 0 : runs(2),
      costBrl: vendas * 0.031,
      costPerRun: 0.031,
    },
    {
      id: "a_trocas",
      name: "Trocas e devoluções",
      live: true,
      runs: trocas,
      previousRuns: runs(104),
      conversations: Math.round(trocas * 0.7),
      resolutionRate: 0.64,
      previousResolutionRate: 0.71,
      handoffs: [
        { reason: "specialist_asked", count: Math.round(trocas * 0.22) },
        { reason: "no_answer", count: Math.round(trocas * 0.14) },
      ],
      p50LatencyMs: 2_900,
      p95LatencyMs: 8_100,
      failures: 0,
      costBrl: trocas * 0.034,
      costPerRun: 0.034,
    },
  ];
  if (period === "30d") {
    agents.push({
      id: "a_frete",
      name: "Frete",
      live: false,
      runs: 37,
      previousRuns: 140,
      conversations: 30,
      resolutionRate: 0.7,
      previousResolutionRate: null,
      handoffs: [{ reason: "no_answer", count: 11 }],
      p50LatencyMs: 2_100,
      p95LatencyMs: 5_400,
      failures: 0,
      costBrl: 0.92,
      costPerRun: 0.0249,
    });
  }
  const reception = {
    runs: runs(64),
    greeted: runs(51),
    handoffs: [{ reason: "rule_match", count: runs(9) }],
    costBrl: runs(372) * 0.006,
  };
  const total = agents.reduce((n, a) => n + a.runs, 0) + reception.runs;
  return {
    period,
    generatedAt: new Date().toISOString(),
    version: 3,
    runs: total,
    costBrl: agents.reduce((n, a) => n + a.costBrl, 0) + reception.costBrl,
    minRuns: 10,
    agents,
    reception,
  };
}

// ---------- números de cada versão ----------

/**
 * As três versões de demonstração (ver `publications` em agents.ts). A 3, no ar há poucos dias,
 * ainda tem poucos atendimentos para comparar. Versões publicadas na demonstração não atenderam.
 */
export function mockVersionsQuality(): VersionQuality[] {
  return [
    {
      version: 3,
      runs: 14,
      resolutionRate: 0.857,
      handoffs: [{ reason: "customer_asked", count: 2 }],
      p50LatencyMs: 2_300,
      p95LatencyMs: 5_800,
      failures: 0,
      costBrl: 0.43,
      costPerRun: 0.0307,
      enough: false,
      resolutionChange: null,
    },
    {
      version: 2,
      runs: 486,
      resolutionRate: 0.81,
      handoffs: [
        { reason: "no_answer", count: 51 },
        { reason: "specialist_asked", count: 28 },
        { reason: "customer_asked", count: 13 },
      ],
      p50LatencyMs: 2_500,
      p95LatencyMs: 7_200,
      failures: 3,
      costBrl: 15.31,
      costPerRun: 0.0315,
      enough: true,
      resolutionChange: 9.0,
    },
    {
      version: 1,
      runs: 233,
      resolutionRate: 0.72,
      handoffs: [{ reason: "no_answer", count: 65 }],
      p50LatencyMs: 2_100,
      p95LatencyMs: 6_400,
      failures: 1,
      costBrl: 5.83,
      costPerRun: 0.025,
      enough: true,
      resolutionChange: null,
    },
  ];
}

// ---------- avisos ----------

const blank = {
  count: null,
  total: null,
  p95LatencyMs: null,
  version: null,
  previousVersion: null,
  changePts: null,
  spentBrl: null,
  limitBrl: null,
  projectedBrl: null,
  onLimit: null,
};

/** Um aviso de funcionamento (para quem edita os agentes) e um de orçamento (para quem vê o uso de IA). */
export function mockAlerts({ agents, usage }: { agents: boolean; usage: boolean }): Alert[] {
  const month = new Date().toISOString().slice(0, 7);
  const list: Alert[] = [];
  if (agents) {
    list.push({ ...blank, code: "injection", severity: "warning", id: "injection:demo", count: 1 });
    list.push({ ...blank, code: "fallback", severity: "warning", id: "fallback:demo", count: 14, total: 38 });
  }
  if (usage) {
    list.push({
      ...blank,
      code: "budget_near",
      severity: "warning",
      id: `budget_near:${month}`,
      spentBrl: 41.3,
      limitBrl: 50,
      projectedBrl: 63.9,
      onLimit: "downgrade",
    });
  }
  return list;
}
