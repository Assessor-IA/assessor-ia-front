import { z } from "zod";

import { api } from "@/lib/api/client";

import {
  agentsQualitySchema,
  alertSchema,
  liveSchema,
  overviewSchema,
  runInsightSchema,
  versionQualitySchema,
  type Period,
} from "./types";

export const reportsApi = {
  overview: (period: Period) => api.get("/reports/overview", { query: { period }, schema: overviewSchema }),
  /** Estado da fila agora. Leve, para atualizar com frequência. */
  live: () => api.get("/reports/live", { schema: liveSchema }),
  /** Qualidade e custo de cada assistente no período (`agents:manage`). */
  agentsQuality: (period: Period) => api.get("/reports/agents", { query: { period }, schema: agentsQualitySchema }),
  /** Como cada versão publicada se saiu no ar (`agents:manage`), da mais nova para a mais antiga. */
  versionsQuality: () => api.get("/reports/versions", { schema: z.array(versionQualitySchema) }),
  /** Avisos do momento: funcionamento (`agents:manage`) e orçamento (`usage:view`). */
  alerts: () => api.get("/reports/alerts", { schema: z.array(alertSchema) }),
  /** Raio-x das respostas do bot numa conversa (`agents:manage`). */
  conversationRuns: (conversationId: string) =>
    api.get(`/reports/conversations/${conversationId}/runs`, { schema: z.array(runInsightSchema) }),
};
