"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { routes } from "@/config/routes";

import { publishStateBadge, publishStateLabels } from "../constants";
import { useAgentsConfig } from "../hooks";
import type { AgentsConfig, PublishState } from "../types";
import { RemovalNotice, RemoveAgentButton } from "./agent-removal";
import { RouterEditor } from "./router-editor";
import { SpecialistEditor } from "./specialist-editor";

/** Molde das telas de edição: voltar, título com a situação e o editor numa coluna larga. */
function EditScreen({
  title,
  description,
  state,
  actions,
  children,
}: {
  title: string;
  description: string;
  state?: PublishState;
  /** Ações do bloco inteiro, ao lado do título (ex.: excluir o assistente). */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <Button asChild variant="ghost" size="sm" className="w-fit">
        <Link href={routes.agents}>
          <ArrowLeft aria-hidden="true" />
          Voltar para Agentes
        </Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {state && state !== "published" && (
              <Badge variant={publishStateBadge[state]}>{publishStateLabels[state]}</Badge>
            )}
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {description} As mudanças ficam como rascunho até você colocar no ar, na tela de Agentes.
          </p>
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

function WithConfig({ children }: { children: (config: AgentsConfig) => React.ReactNode }) {
  // Confere a cada 30 segundos se alguém salvou, para avisar antes de a pessoa clicar em salvar.
  const { data, isPending, isError, refetch } = useAgentsConfig({ watch: true });
  if (isPending) return <Skeleton className="h-96 max-w-6xl rounded-xl" aria-busy="true" />;
  if (isError || !data) {
    return (
      <div role="alert" className="flex max-w-6xl flex-col items-start gap-3 rounded-xl border bg-card p-5 text-sm">
        Não foi possível carregar os agentes.
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  return <div className="animate-reveal">{children(data)}</div>;
}

export function RulesScreen() {
  return (
    <WithConfig>
      {(config) => (
        <EditScreen
          title="Regras de conduta"
          description="Como todos os assistentes devem se comportar com os clientes."
          state={config.router.state}
        >
          <RouterEditor section="rules" router={config.router} />
        </EditScreen>
      )}
    </WithConfig>
  );
}

export function ReceptionScreen() {
  return (
    <WithConfig>
      {(config) => (
        <EditScreen
          title="Recepção"
          description="Como a recepção escolhe o assistente e o que acontece quando o atendimento automático não resolve."
          state={config.router.state}
        >
          <RouterEditor section="reception" router={config.router} />
        </EditScreen>
      )}
    </WithConfig>
  );
}

export function NewAgentScreen() {
  return (
    <EditScreen
      title="Novo assistente"
      description="Crie um assistente para cada tipo de assunto, com as bases que ele pode consultar."
    >
      <SpecialistEditor />
    </EditScreen>
  );
}

export function AgentScreen() {
  const { id } = useParams<{ id: string }>();
  return (
    <WithConfig>
      {(config) => {
        const agent = config.specialists.find((s) => s.id === id);
        if (!agent) {
          return (
            <EmptyState
              title="Assistente não encontrado"
              description="Ele pode ter sido removido. Volte para a tela de Agentes."
              action={
                <Button asChild variant="outline">
                  <Link href={routes.agents}>Voltar para Agentes</Link>
                </Button>
              }
            />
          );
        }
        return (
          <EditScreen
            title={agent.name}
            description="O que este assistente atende, o que consulta e como age com o cliente."
            state={agent.state}
            actions={agent.state !== "removed" && <RemoveAgentButton agent={agent} />}
          >
            {agent.state === "removed" && <RemovalNotice agent={agent} />}
            {/* key: depois de salvar com outro nome, o formulário recomeça com os valores salvos. */}
            <SpecialistEditor key={agent.id} agent={agent} locked={agent.state === "removed"} />
          </EditScreen>
        );
      }}
    </WithConfig>
  );
}
