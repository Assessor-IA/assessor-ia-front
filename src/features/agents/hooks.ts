"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/errors";

import { agentsApi } from "./api";
import type { AgentsConfig, RouterConfig, SpecialistDraft, TestMessage, TestVersion } from "./types";

export const agentKeys = {
  all: ["agents"] as const,
  config: () => [...agentKeys.all, "config"] as const,
  versions: () => [...agentKeys.all, "versions"] as const,
  version: (version: number) => [...agentKeys.all, "versions", version] as const,
  presence: () => [...agentKeys.all, "presence"] as const,
  editing: (target: string) => [...agentKeys.all, "presence", target] as const,
};

/** De quanto em quanto tempo as telas de edição conferem se alguém mudou o rascunho ou ainda está nele. */
export const WATCH_INTERVAL_MS = 30_000;

/**
 * `watch`: nas telas de edição, confere a cada 30 segundos se alguém salvou o rascunho, para avisar
 * antes de a pessoa clicar em salvar. Com a aba escondida, para; volta a conferir ao voltar para ela.
 */
export function useAgentsConfig({ watch = false }: { watch?: boolean } = {}) {
  return useQuery({
    queryKey: agentKeys.config(),
    queryFn: agentsApi.config,
    refetchInterval: watch ? WATCH_INTERVAL_MS : false,
  });
}

/** Outra pessoa gravou antes (409 edit_conflict ou draft_changed): busca o rascunho de novo para comparar. */
function useRefetchOnConflict() {
  const queryClient = useQueryClient();
  return (error: Error) => {
    if (error instanceof ApiError && error.status === 409) {
      void queryClient.invalidateQueries({ queryKey: agentKeys.config() });
    }
  };
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: agentKeys.all });
}

export function useSaveRouter() {
  const queryClient = useQueryClient();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: ({ router, revision }: { router: RouterConfig; revision: number }) =>
      agentsApi.saveRouter(router, revision),
    onError: onConflict,
    onSuccess: (config) => {
      queryClient.setQueryData<AgentsConfig>(agentKeys.config(), config);
      toast.success("Salvo como rascunho. Coloque no ar para valer no atendimento.");
    },
  });
}

export function useCreateSpecialist() {
  const refresh = useRefresh();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: (draft: SpecialistDraft) => agentsApi.createSpecialist(draft),
    onSuccess: (agent) => {
      void refresh();
      toast.success(`Agente “${agent.name}” criado como rascunho.`);
    },
  });
}

export function useSaveSpecialist(id: string) {
  const refresh = useRefresh();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: ({ draft, revision }: { draft: SpecialistDraft; revision: number }) =>
      agentsApi.saveSpecialist(id, draft, revision),
    onError: onConflict,
    onSuccess: () => {
      void refresh();
      toast.success("Rascunho salvo.");
    },
  });
}

/** Guarda a configuração que a API devolveu e marca o histórico para recarregar. */
function useApplyConfig() {
  const queryClient = useQueryClient();
  return (config: AgentsConfig) => {
    queryClient.setQueryData<AgentsConfig>(agentKeys.config(), config);
    void queryClient.invalidateQueries({ queryKey: agentKeys.versions() });
  };
}

export function useRemoveSpecialist() {
  const apply = useApplyConfig();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: (agent: { id: string; name: string; revision: number }) =>
      agentsApi.removeSpecialist(agent.id, agent.revision),
    onError: onConflict,
    onSuccess: (config, agent) => {
      apply(config);
      const stays = config.specialists.some((s) => s.id === agent.id);
      toast.success(
        stays
          ? `“${agent.name}” sai do atendimento quando você colocar as mudanças no ar.`
          : `Assistente “${agent.name}” excluído.`,
      );
    },
  });
}

export function useKeepSpecialist() {
  const apply = useApplyConfig();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: (agent: { id: string; name: string }) => agentsApi.keepSpecialist(agent.id),
    onSuccess: (config, agent) => {
      apply(config);
      toast.success(`“${agent.name}” continua no atendimento.`);
    },
  });
}

export function useDiscardChanges() {
  const apply = useApplyConfig();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: (draftRevision: string) => agentsApi.discard(draftRevision),
    onError: onConflict,
    onSuccess: (config) => {
      apply(config);
      toast.success("Mudanças descartadas. Tudo voltou a ser igual ao que está no ar.");
    },
  });
}

export function useVersions() {
  return useQuery({ queryKey: agentKeys.versions(), queryFn: agentsApi.versions });
}

/** Uma versão inteira. Só busca quando há uma versão escolhida. */
export function useVersion(version: number | null) {
  return useQuery({
    queryKey: agentKeys.version(version ?? 0),
    queryFn: () => agentsApi.version(version!),
    enabled: version !== null,
    // Uma versão publicada nunca muda.
    staleTime: Infinity,
  });
}

export function useRestoreVersion() {
  const apply = useApplyConfig();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: ({ version, draftRevision }: { version: number; draftRevision: string }) =>
      agentsApi.restore(version, draftRevision),
    onError: onConflict,
    onSuccess: (config, { version }) => {
      apply(config);
      toast.success(`Versão ${version} carregada no rascunho. Confira e coloque no ar para valer no atendimento.`);
    },
  });
}

export function usePublish() {
  const apply = useApplyConfig();
  const onConflict = useRefetchOnConflict();
  return useMutation({
    meta: { inlineError: true },
    mutationFn: (draftRevision: string) => agentsApi.publish(draftRevision),
    onError: onConflict,
    onSuccess: (config) => {
      apply(config);
      toast.success(`Versão ${config.publishedVersion} publicada. O atendimento já usa os agentes novos.`);
    },
  });
}

export function useSuggest() {
  return useMutation({ meta: { inlineError: true }, mutationFn: agentsApi.suggest });
}

export function useTestMessage() {
  return useMutation({
    mutationFn: (args: { version: TestVersion; history: TestMessage[]; text: string }) => agentsApi.test(args),
    onError: () => {},
  });
}

// ---------- quem está editando (decisão 0026) ----------

/** Quem mais está editando algum rascunho agora. Para a tela de Agentes e o mapa do fluxo. */
export function usePresence() {
  return useQuery({
    queryKey: agentKeys.presence(),
    queryFn: agentsApi.presence,
    refetchInterval: WATCH_INTERVAL_MS,
    // Um aviso que falhou não merece outra tentativa nem mensagem de erro: some até o próximo sinal.
    retry: false,
  });
}

/**
 * A tela de edição de um rascunho avisa que está aberta a cada 30 segundos e, ao sair, avisa que
 * fechou. Devolve quem mais está com este mesmo rascunho aberto. É só um aviso: não trava ninguém.
 */
export function useEditingPresence(target: string | null) {
  const query = useQuery({
    queryKey: agentKeys.editing(target ?? ""),
    queryFn: () => agentsApi.touchPresence(target!),
    enabled: target !== null,
    refetchInterval: WATCH_INTERVAL_MS,
    staleTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (target === null) return;
    return () => {
      void agentsApi.leavePresence(target).catch(() => undefined);
    };
  }, [target]);
  return target === null ? [] : (query.data ?? []).filter((p) => p.target === target);
}
