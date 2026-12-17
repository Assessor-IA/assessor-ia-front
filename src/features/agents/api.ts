import { api } from "@/lib/api/client";

import { z } from "zod";

import {
  agentsConfigSchema,
  agentsPresenceSchema,
  agentsVersionSchema,
  specialistSchema,
  suggestionSchema,
  testReplySchema,
  versionSummarySchema,
  type RouterConfig,
  type SpecialistDraft,
  type TestMessage,
  type TestVersion,
} from "./types";

export const agentsApi = {
  /** Roteador, especialistas (rascunhos) e o estado da publicação. */
  config: () => api.get("/agents", { schema: agentsConfigSchema }),

  /** `revision`: a que a tela abriu. Se outra pessoa gravou depois, 409 edit_conflict e nada é gravado. */
  saveRouter: (router: RouterConfig, revision: number) =>
    api.put("/agents/router", { ...router, revision }, { schema: agentsConfigSchema }),

  createSpecialist: (draft: SpecialistDraft) => api.post("/agents/specialists", draft, { schema: specialistSchema }),

  saveSpecialist: (id: string, draft: SpecialistDraft, revision: number) =>
    api.put(`/agents/specialists/${id}`, { ...draft, revision }, { schema: specialistSchema }),

  /** A IA sugere os assuntos e as perguntas de exemplo a partir dos documentos das bases. */
  suggest: (input: { name: string; baseIds: string[] }) =>
    api.post("/agents/suggest", input, { schema: suggestionSchema }),

  /**
   * Exclui um assistente. Se nunca foi ao ar, some na hora; se está no ar, fica marcado e sai do
   * atendimento na próxima publicação.
   */
  removeSpecialist: (id: string, revision: number) =>
    api.delete(`/agents/specialists/${id}`, { query: { revision }, schema: agentsConfigSchema }),

  /** Desfaz a exclusão de um assistente que ainda está no ar. */
  keepSpecialist: (id: string) => api.post(`/agents/specialists/${id}/keep`, undefined, { schema: agentsConfigSchema }),

  /** Descarta o rascunho: tudo volta a ser igual ao que está no ar. */
  discard: (draftRevision: string) => api.post("/agents/discard", { draftRevision }, { schema: agentsConfigSchema }),

  /** Versões publicadas, da mais nova para a mais antiga. */
  versions: () => api.get("/agents/versions", { schema: z.array(versionSummarySchema) }),

  version: (version: number) => api.get(`/agents/versions/${version}`, { schema: agentsVersionSchema }),

  /** Carrega uma versão no rascunho. Só vale no atendimento depois de colocar no ar. */
  restore: (version: number, draftRevision: string) =>
    api.post(`/agents/versions/${version}/restore`, { draftRevision }, { schema: agentsConfigSchema }),

  /**
   * Publica roteador e especialistas juntos, numa nova versão do conjunto. `draftRevision`: a marca do
   * rascunho que a pessoa revisou; se alguém mudou depois, 409 draft_changed e nada vai ao ar.
   */
  publish: (draftRevision: string) => api.post("/agents/publish", { draftRevision }, { schema: agentsConfigSchema }),

  /** Quem mais está editando algum rascunho agora. */
  presence: () => api.get("/agents/presence", { schema: z.array(agentsPresenceSchema) }),

  /** A tela continua aberta (a cada 30 segundos). Devolve quem mais está editando. */
  touchPresence: (target: string) =>
    api.post("/agents/presence", { target }, { schema: z.array(agentsPresenceSchema) }),

  /** Saiu da tela: o aviso some na hora para os outros. */
  leavePresence: (target: string) => api.delete(`/agents/presence/${target}`),

  /**
   * Simulador. No backend real a execução é assíncrona (run_id + consulta);
   * aqui o contrato já entrega o resultado final para a tela.
   */
  test: (args: { version: TestVersion; history: TestMessage[]; text: string }) =>
    api.post("/agents/test", args, { schema: testReplySchema }),
};
