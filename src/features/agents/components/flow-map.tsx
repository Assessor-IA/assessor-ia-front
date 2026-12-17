"use client";

import { CircleAlert, DoorOpen, FlaskConical, HelpCircle, Plus, Search, ShieldCheck, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils";

import { publishStateBadge, publishStateLabels } from "../constants";
import { usePresence } from "../hooks";
import { useAgentsUi, type Selection } from "../store";
import { lastTestPath } from "../test-path";
import { ROUTER_TARGET, type AgentsConfig, type PublishState, type Specialist } from "../types";
import { namesText } from "./concurrent-editing";

/** A partir de quantos assistentes a busca aparece. */
const SEARCH_FROM = 7;

/**
 * Fluxograma em camadas fixas: regras de conduta (valem para tudo), recepção, assistentes e o que
 * acontece quando não dá para responder. Todo assistente se liga só à recepção, então não
 * desenhamos uma seta por assistente: a grade cresce sem virar um emaranhado. Clicar num bloco abre
 * o resumo dele; o caminho do último teste fica em destaque.
 */
export function FlowMap({ config }: { config: AgentsConfig }) {
  const selection = useAgentsUi((s) => s.summary);
  const requestSelect = useAgentsUi((s) => s.openSummary);
  const openTest = useAgentsUi((s) => s.openTest);
  const navigate = useRouter();
  const messages = useAgentsUi((s) => s.simMessages);
  const [query, setQuery] = useState("");

  const path = lastTestPath(messages);
  const is = (sel: Selection) =>
    !!selection &&
    sel.kind === selection.kind &&
    (sel.kind !== "agent" || (selection.kind === "agent" && selection.id === sel.id));

  const { router, specialists } = config;
  // Quem está com cada rascunho aberto agora. A Recepção e as regras de conduta são o mesmo rascunho.
  const { data: presence = [] } = usePresence();
  const editingOf = (target: string) => namesText(presence.filter((p) => p.target === target)) || undefined;
  // Quem vai sair na próxima publicação ainda aparece, mas não conta como ativo.
  const active = specialists.filter((s) => s.active && s.state !== "removed").length;
  const term = normalize(query.trim());
  const visible = term ? specialists.filter((s) => normalize(`${s.name} ${s.intent}`).includes(term)) : specialists;
  // Situações ativas: as fixas ligadas e as regras de encaminhamento da empresa.
  const teamRules =
    [router.handoffRules.customerAsks, router.handoffRules.noAnswer, router.handoffRules.toolFailure].filter(Boolean)
      .length + router.handoffRules.alwaysHuman.length;

  return (
    <section aria-labelledby="flow-title" className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="flow-title" className="text-base font-semibold">
            Como o atendimento funciona
          </h2>
          <p className="text-xs text-muted-foreground">Clique em um bloco para ver como ele está e editar.</p>
        </div>
        <Button variant="outline" size="sm" onClick={openTest}>
          <FlaskConical aria-hidden="true" />
          Testar uma mensagem
        </Button>
      </header>

      {path && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-primary" />
          Em destaque, o caminho da última mensagem de teste.
        </p>
      )}

      <ol aria-label="Etapas do atendimento" className="flex flex-col items-stretch">
        <li className="flex justify-center">
          <FlowNode
            className="w-full max-w-md"
            selected={is({ kind: "rules" })}
            passed={!!path}
            onClick={() => requestSelect({ kind: "rules" })}
            icon={<ShieldCheck aria-hidden="true" className="size-4" />}
            title="Regras de conduta"
            subtitle={firstLine(router.guidelines)}
            state={router.state}
            editing={editingOf(ROUTER_TARGET)}
            footer={
              <span className="text-xs text-muted-foreground">
                {router.reviewAnswers ? "Revisão das respostas ligada" : "Revisão das respostas desligada"}
              </span>
            }
          />
        </li>

        <Connector passed={!!path} />

        <li className="flex justify-center">
          <FlowNode
            className="w-full max-w-xs"
            selected={is({ kind: "router" })}
            passed={!!path}
            onClick={() => requestSelect({ kind: "router" })}
            icon={<DoorOpen aria-hidden="true" className="size-4" />}
            title="Recepção"
            subtitle="Lê cada mensagem e entende o assunto"
            state={router.state}
            editing={editingOf(ROUTER_TARGET)}
          />
        </li>

        <Connector passed={!!path && path.agentIds.size > 0} />

        <li>
          <div className="flex flex-col gap-3 rounded-xl border border-dashed p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                Assistentes{" "}
                <span className="font-normal text-muted-foreground">
                  · {active} {active === 1 ? "ativo" : "ativos"}
                </span>
              </h3>
              {specialists.length >= SEARCH_FROM && (
                <div className="relative w-full sm:w-56">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <label htmlFor="flow-search" className="sr-only">
                    Buscar assistente
                  </label>
                  <Input
                    id="flow-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar assistente"
                    className="h-9 pl-9"
                  />
                </div>
              )}
            </div>

            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-2">
              {visible.map((agent) => (
                <li key={agent.id} className="flex">
                  <AgentNode
                    agent={agent}
                    selected={is({ kind: "agent", id: agent.id })}
                    passed={!!path?.agentIds.has(agent.id)}
                    editing={editingOf(agent.id)}
                    onClick={() => requestSelect({ kind: "agent", id: agent.id })}
                  />
                </li>
              ))}
              {!term && (
                <li className="flex">
                  <button
                    type="button"
                    onClick={() => navigate.push(routes.agentNew)}
                    className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Novo assistente
                  </button>
                </li>
              )}
            </ul>
            {term && !visible.length && (
              <p className="text-sm text-muted-foreground">Nenhum assistente encontrado para “{query.trim()}”.</p>
            )}
          </div>
        </li>

        <Connector passed={path?.outcome === "asked" || path?.outcome === "handoff"} />

        <li>
          <div className="flex flex-col gap-3 rounded-xl border border-dashed p-3">
            <div>
              <h3 className="text-sm font-semibold">Quando o atendimento automático não resolve</h3>
              <p className="text-xs text-muted-foreground">
                Os dois caminhos possíveis quando a recepção ou um assistente não consegue responder.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <FlowNode
                selected={is({ kind: "fallback" })}
                passed={path?.outcome === "asked"}
                onClick={() => requestSelect({ kind: "fallback" })}
                icon={<HelpCircle aria-hidden="true" className="size-4" />}
                title="Não entendeu o assunto"
                subtitle={
                  router.fallback === "ask"
                    ? "A recepção pergunta ao cliente sobre o que ele quer falar"
                    : "A conversa vai direto para a equipe"
                }
              />
              <FlowNode
                selected={is({ kind: "team" })}
                passed={path?.outcome === "handoff"}
                onClick={() => requestSelect({ kind: "team" })}
                icon={<Users aria-hidden="true" className="size-4" />}
                title="Precisa de uma pessoa"
                subtitle={
                  teamRules
                    ? `A conversa vai para a fila da equipe, em Conversas. Acontece em ${teamRules} ${
                        teamRules === 1 ? "situação" : "situações"
                      }`
                    : "Só quando alguém da equipe assume pelo botão na conversa"
                }
              />
            </div>
          </div>
        </li>
      </ol>
    </section>
  );
}

function AgentNode({
  agent,
  selected,
  passed,
  editing,
  onClick,
}: {
  agent: Specialist;
  selected: boolean;
  passed: boolean;
  /** Quem está com o assistente aberto agora. */
  editing?: string;
  onClick: () => void;
}) {
  return (
    <FlowNode
      className="w-full"
      editing={editing}
      selected={selected}
      passed={passed}
      muted={!agent.active || agent.state === "removed"}
      onClick={onClick}
      title={agent.name}
      subtitle={agent.intent}
      state={agent.state}
      footer={
        agent.state === "removed" ? (
          <span className="text-xs text-muted-foreground">Atende até a próxima publicação</span>
        ) : !agent.active ? (
          <span className="text-xs text-muted-foreground">Desativado</span>
        ) : !agent.baseIds.length ? (
          <span className="inline-flex items-center gap-1 text-xs text-warning">
            <CircleAlert aria-hidden="true" className="size-3.5" />
            Sem o que consultar
          </span>
        ) : null
      }
    />
  );
}

function FlowNode({
  selected,
  passed,
  onClick,
  icon,
  title,
  subtitle,
  state,
  footer,
  muted,
  editing,
  className,
}: {
  selected: boolean;
  passed?: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  title: string;
  subtitle: string;
  state?: PublishState;
  footer?: React.ReactNode;
  muted?: boolean;
  /** Nomes de quem está com este rascunho aberto agora. */
  editing?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex min-h-24 cursor-pointer flex-col gap-1.5 rounded-xl border bg-card px-3.5 py-3 text-left transition-colors hover:bg-secondary/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none",
        passed && "border-primary/60 bg-primary/5",
        selected && "border-primary ring-1 ring-primary",
        muted && "border-dashed",
        className,
      )}
    >
      <span className="flex w-full items-start justify-between gap-2">
        <span className={cn("flex items-center gap-2 text-sm font-semibold", muted && "text-muted-foreground")}>
          {icon}
          {title}
        </span>
        {state && state !== "published" && (
          <Badge variant={publishStateBadge[state]}>{publishStateLabels[state]}</Badge>
        )}
      </span>
      <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{subtitle}</span>
      {footer}
      {editing && (
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-info-soft px-2 py-0.5 text-xs font-medium text-info">
          <Users aria-hidden="true" className="size-3.5" />
          {editing} editando agora
        </span>
      )}
      {passed && (
        <span className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
          Passou aqui no último teste
        </span>
      )}
    </button>
  );
}

function Connector({ passed }: { passed: boolean }) {
  return (
    <li aria-hidden="true" className="flex justify-center py-1">
      <span
        className={cn(
          "h-5 w-0.5 rounded-full transition-colors motion-reduce:transition-none",
          passed ? "bg-primary" : "bg-border",
        )}
      />
    </li>
  );
}

/** Primeira linha das regras, para o bloco do fluxograma. */
function firstLine(text: string) {
  return (
    text
      .split("\n")
      .find((line) => line.trim())
      ?.trim() ?? ""
  );
}

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
