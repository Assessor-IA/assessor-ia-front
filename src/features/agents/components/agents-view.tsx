"use client";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertsBar } from "@/features/reports/components/alerts-bar";

import { useAgentsConfig } from "../hooks";
import { useAgentsUi } from "../store";
import { FlowMap } from "./flow-map";
import { PublishBar } from "./publish-bar";
import { QualityPanel } from "./quality-panel";
import { SummaryDialog } from "./summary-dialog";
import { TestPanel } from "./test-panel";

/**
 * Tela de Agentes: o fluxograma ocupa a largura toda. Clicar num bloco abre o resumo dele (modal);
 * editar leva para uma tela própria. O painel ao lado só aparece para testar uma mensagem.
 */
export function AgentsView() {
  const { data: config, isPending, isError, refetch } = useAgentsConfig();
  const testOpen = useAgentsUi((s) => s.testOpen);

  if (isPending) {
    return <Skeleton className="h-[520px] rounded-xl" aria-busy="true" />;
  }

  if (isError || !config) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5 text-sm">
        Não foi possível carregar os agentes.
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  return (
    <div className="flex animate-reveal flex-col gap-5">
      <AlertsBar />
      <PublishBar config={config} />
      <div className={testOpen ? "grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]" : "grid gap-5"}>
        <FlowMap config={config} />
        {testOpen && <TestPanel config={config} />}
      </div>
      <QualityPanel agentIds={config.specialists.map((s) => s.id)} />
      <SummaryDialog config={config} />
    </div>
  );
}
