import { z } from "zod";

/**
 * Contratos do multi-agente. Alinhados com o módulo agents/orchestration do FastAPI.
 *
 * Um ROTEADOR por empresa lê cada mensagem, detecta a(s) intenção(ões) e chama o(s)
 * ESPECIALISTA(S) certos. Cada especialista responde só com as bases que pode consultar.
 * Tudo é editado como rascunho e publicado junto, numa versão do conjunto.
 */

/**
 * Situação de um item em relação à versão publicada. "removed": assistente que está no ar e foi
 * excluído; ele continua atendendo até a próxima publicação.
 */
export const publishStateSchema = z.enum(["new", "changed", "published", "removed"]);

/** Limites das regras de encaminhamento (os mesmos do backend). */
export const MAX_ALWAYS_HUMAN = 10;
export const MAX_ALWAYS_HUMAN_LENGTH = 120;

/** Começo do motivo do transbordo quando uma regra de encaminhamento bateu (texto do backend). */
export const RULE_MATCH_PREFIX = "Regra de encaminhamento: ";

export const handoffRulesSchema = z.object({
  /** Nenhum especialista achou base para responder. */
  noAnswer: z.boolean(),
  /** O cliente pediu para falar com uma pessoa. */
  customerAsks: z.boolean(),
  /** Quantas vezes seguidas o roteador pode não entender antes de transferir. 0 = desligado. */
  misunderstandings: z.number().int().min(0).max(5),
  /** Uma ferramenta falhou ou o limite de etapas/tempo foi atingido. */
  toolFailure: z.boolean(),
  /**
   * Regras de encaminhamento escritas pela empresa: quando uma pessoa assume direto, antes de chamar
   * qualquer assistente ("menciona Procon ou advogado"). Até 10, de até 120 caracteres.
   */
  alwaysHuman: z
    .array(
      z
        .string()
        .trim()
        .min(3, "Escreva a situação com pelo menos 3 caracteres.")
        .max(MAX_ALWAYS_HUMAN_LENGTH, `Use até ${MAX_ALWAYS_HUMAN_LENGTH} caracteres.`),
    )
    .max(MAX_ALWAYS_HUMAN, `Até ${MAX_ALWAYS_HUMAN} situações.`),
});

export const routerConfigSchema = z.object({
  /** Regras de conduta: valem para todos os assistentes e vão inteiras em cada resposta. */
  guidelines: z.string(),
  /** O que fazer quando nenhuma intenção passa da confiança mínima. */
  fallback: z.enum(["ask", "handoff"]),
  /** 0 a 1. Abaixo disso, a intenção é considerada incerta. */
  confidenceThreshold: z.number().min(0.3).max(0.95),
  /** Quantos especialistas podem responder a uma mesma mensagem (multi-intenção). */
  maxIntentsPerMessage: z.number().int().min(1).max(3),
  handoffRules: handoffRulesSchema,
  /** Antes de enviar, um passo confere cada resposta contra as regras de conduta. */
  reviewAnswers: z.boolean(),
});

export const specialistDraftSchema = z.object({
  name: z.string(),
  /** Quando o roteador deve chamar este agente. É o principal sinal para detectar a intenção. */
  intent: z.string(),
  /** Frases de clientes que caem nesta intenção. Ajudam o roteador a acertar. */
  examples: z.array(z.string()),
  instructions: z.string(),
  baseIds: z.array(z.string()),
  canHandoff: z.boolean(),
  active: z.boolean(),
});

/**
 * Revisão do rascunho e quem gravou por último (decisão 0026 do backend). Quem salva manda a revisão
 * que abriu; se outra pessoa gravou depois, a API responde 409 edit_conflict e nada é gravado.
 */
const draftStampFields = {
  revision: z.number().int(),
  updatedBy: z.string().nullable(),
};

export const specialistSchema = specialistDraftSchema.extend({
  id: z.string(),
  state: publishStateSchema,
  updatedAt: z.iso.datetime(),
  ...draftStampFields,
});

export const routerSchema = routerConfigSchema.extend({
  state: publishStateSchema,
  /** null: a Recepção ainda está no padrão, ninguém gravou. */
  updatedAt: z.iso.datetime().nullable(),
  ...draftStampFields,
});

export const agentsConfigSchema = z.object({
  router: routerSchema,
  specialists: z.array(specialistSchema),
  /** Versão publicada do conjunto (roteador + especialistas). 0 = nada publicado ainda. */
  publishedVersion: z.number(),
  publishedAt: z.iso.datetime().nullable(),
  publishedBy: z.string().nullable(),
  pendingChanges: z.number(),
  /** Marca do rascunho inteiro: vai de volta ao publicar, descartar ou restaurar. */
  draftRevision: z.string(),
});

/** Detalhes do 409 edit_conflict e draft_changed: quem gravou por último e quando. */
export const draftStampSchema = z.object({
  revision: z.number().int(),
  updatedBy: z.string().nullable(),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

/** Alguém com a tela de um rascunho aberta. `target`: "router" ou o id do assistente. */
export const agentsPresenceSchema = z.object({
  target: z.string(),
  userId: z.string(),
  userName: z.string(),
  seenAt: z.iso.datetime(),
});

/** Alvo da presença para a Recepção e as regras de conduta, que são o mesmo rascunho. */
export const ROUTER_TARGET = "router";

// ---------- versões publicadas ----------

/** O que uma versão mudou em relação à anterior, pelos nomes dos assistentes. */
export const versionChangesSchema = z.object({
  added: z.array(z.string()),
  changed: z.array(z.string()),
  removed: z.array(z.string()),
  routerChanged: z.boolean(),
});

export const versionSummarySchema = z.object({
  version: z.number().int(),
  publishedAt: z.iso.datetime(),
  publishedBy: z.string(),
  changes: versionChangesSchema,
  /** É a versão que está no ar agora. */
  current: z.boolean(),
});

/** Uma publicação inteira: a Recepção e os assistentes como estavam no ar naquela versão. */
export const agentsVersionSchema = z.object({
  version: z.number().int(),
  publishedAt: z.iso.datetime(),
  publishedBy: z.string(),
  router: routerConfigSchema,
  specialists: z.array(specialistDraftSchema.extend({ id: z.string() })),
});

// ---------- simulador ----------

export const testMessageSchema = z.object({
  role: z.enum(["customer", "assistant"]),
  text: z.string(),
});

export const intentDetectionSchema = z.object({
  agentId: z.string(),
  agentName: z.string(),
  confidence: z.number(),
  /** Passou da confiança mínima e foi chamado. */
  selected: z.boolean(),
});

export const testReplySchema = z.object({
  /** Uma parte por especialista chamado. Vazio quando o roteador perguntou ou transferiu. */
  parts: z.array(
    z.object({
      agentId: z.string().nullable(),
      agentName: z.string(),
      text: z.string(),
      sources: z.array(z.object({ title: z.string(), baseName: z.string() })),
    }),
  ),
  trace: z.object({
    intents: z.array(intentDetectionSchema),
    /** greeted: cumprimento, agradecimento ou despedida, que a própria recepção responde. */
    outcome: z.enum(["answered", "asked", "handoff", "greeted"]),
    /** Motivo do transbordo, quando houve. */
    handoffReason: z.string().nullable(),
    steps: z.number(),
    latencyMs: z.number(),
  }),
});

export type PublishState = z.infer<typeof publishStateSchema>;
export type HandoffRules = z.infer<typeof handoffRulesSchema>;
export type RouterConfig = z.infer<typeof routerConfigSchema>;
export type SpecialistDraft = z.infer<typeof specialistDraftSchema>;
export type Specialist = z.infer<typeof specialistSchema>;
export type AgentsConfig = z.infer<typeof agentsConfigSchema>;
export type DraftStamp = z.infer<typeof draftStampSchema>;
export type AgentsPresence = z.infer<typeof agentsPresenceSchema>;
export type VersionChanges = z.infer<typeof versionChangesSchema>;
export type VersionSummary = z.infer<typeof versionSummarySchema>;
export type AgentsVersion = z.infer<typeof agentsVersionSchema>;
export type TestMessage = z.infer<typeof testMessageSchema>;
export type TestReply = z.infer<typeof testReplySchema>;
export type TestVersion = "draft" | "published";

// ---------- formulários ----------

export const specialistFormSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome ao assistente.").max(40, "Use até 40 caracteres."),
  intent: z
    .string()
    .trim()
    .min(15, "Descreva em uma frase sobre o que ele atende (ou use Sugerir com IA).")
    .max(300, "Use até 300 caracteres."),
  /** Uma frase por linha no formulário. */
  examples: z.string(),
  instructions: z
    .string()
    .trim()
    .min(20, "Escreva como ele deve agir com o cliente.")
    .max(4000, "Use até 4.000 caracteres."),
  baseIds: z.array(z.string()),
  canHandoff: z.boolean(),
  active: z.boolean(),
});

export type SpecialistForm = z.infer<typeof specialistFormSchema>;

export const routerFormSchema = routerConfigSchema
  .extend({
    guidelines: z
      .string()
      .trim()
      .min(10, "Escreva as regras de conduta do atendimento.")
      .max(6000, "Use até 6.000 caracteres."),
  })
  .superRefine((router, ctx) => {
    // Mesma regra do backend: a mesma situação duas vezes (sem diferenciar maiúsculas) é recusada.
    const seen = new Set<string>();
    router.handoffRules.alwaysHuman.forEach((rule, index) => {
      const key = rule.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "Essa situação já está na lista.",
          path: ["handoffRules", "alwaysHuman", index],
        });
      }
      seen.add(key);
    });
  });

/** O que a IA sugere a partir dos documentos das bases escolhidas. */
export const suggestionSchema = z.object({
  intent: z.string(),
  examples: z.array(z.string()),
});

export type Suggestion = z.infer<typeof suggestionSchema>;

export type RouterForm = z.infer<typeof routerFormSchema>;

export function examplesToText(examples: string[]) {
  return examples.join("\n");
}

export function textToExamples(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);
}
