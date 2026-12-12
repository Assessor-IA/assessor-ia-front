import { z } from "zod";

import { api } from "@/lib/api/client";

import { agentsQualitySchema, liveSchema, overviewSchema, runInsightSchema, type Period } from "./types";

export const reportsApi = {
  overview: (period: Period) => api.get("/reports/overview", { query: { period }, schema: overviewSchema }),
  /** Estado da fila agora. Leve, para atualizar com frequência. */
  live: () => api.get("/reports/live", { schema: liveSchema }),
  /** Qualidade e custo de cada assistente no período (`agents:manage`). */
  agentsQuality: (period: Period) => api.get("/reports/agents", { query: { period }, schema: agentsQualitySchema }),
  /** Raio-x das respostas do bot numa conversa (`agents:manage`). */
  conversationRuns: (conversationId: string) =>
    api.get(`/reports/conversations/${conversationId}/runs`, { schema: z.array(runInsightSchema) }),
};
