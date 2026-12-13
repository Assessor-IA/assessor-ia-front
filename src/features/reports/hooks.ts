"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { reportsApi } from "./api";
import type { Period } from "./types";

export const reportKeys = {
  all: ["reports"] as const,
  overview: (period: Period) => [...reportKeys.all, "overview", period] as const,
  live: () => [...reportKeys.all, "live"] as const,
  agentsQuality: (period: Period) => [...reportKeys.all, "agents", period] as const,
  versions: () => [...reportKeys.all, "versions"] as const,
  alerts: () => [...reportKeys.all, "alerts"] as const,
  runs: (conversationId: string) => [...reportKeys.all, "runs", conversationId] as const,
};

export function useAgentsQuality(period: Period) {
  return useQuery({
    queryKey: reportKeys.agentsQuality(period),
    queryFn: () => reportsApi.agentsQuality(period),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

/** Avisos do momento, atualizados a cada minuto. `enabled`: só para quem pode ver algum aviso. */
export function useAlerts(enabled: boolean) {
  return useQuery({ queryKey: reportKeys.alerts(), queryFn: reportsApi.alerts, enabled, refetchInterval: 60_000 });
}

export function useVersionsQuality() {
  return useQuery({ queryKey: reportKeys.versions(), queryFn: reportsApi.versionsQuality, staleTime: 60_000 });
}

/**
 * Raio-x das respostas do bot de uma conversa. Só busca quando alguém abre um raio-x; uma resposta
 * nova da conversa invalida a lista (ver o painel da conversa).
 */
export function useConversationRuns(conversationId: string, enabled: boolean) {
  return useQuery({
    queryKey: reportKeys.runs(conversationId),
    queryFn: () => reportsApi.conversationRuns(conversationId),
    enabled,
    staleTime: 30_000,
  });
}

export function useOverview(period: Period) {
  return useQuery({
    queryKey: reportKeys.overview(period),
    queryFn: () => reportsApi.overview(period),
    // Ao trocar o período, mantém o painel anterior na tela até o novo chegar (sem piscar).
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

export function useLive() {
  return useQuery({
    queryKey: reportKeys.live(),
    queryFn: reportsApi.live,
    refetchInterval: 10_000,
  });
}
