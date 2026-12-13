"use client";

import { ArrowDown, ArrowUp, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { agentPath } from "@/config/routes";
import { formatBRL } from "@/features/ai/format";
import { handoffKindLabel } from "@/features/reports/constants";
import { formatInt, formatMs, formatPercent } from "@/features/reports/format";
import { useAgentsQuality } from "@/features/reports/hooks";
import type { AgentsQuality, Period } from "@/features/reports/types";
import { cn } from "@/lib/utils";

const periods: { value: Period; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
];

/** "em relação a ontem", para a variação da resolução. */
const previousLabel: Record<Period, string> = {
  today: "a ontem",
  "7d": "aos 7 dias anteriores",
  "30d": "aos 30 dias anteriores",
};

type Agent = AgentsQuality["agents"][number];
type Handoffs = Agent["handoffs"];

/**
 * Como cada assistente está indo: quanto atende, quanto resolve sem a equipe, por que passa para a
 * equipe, quanto demora e quanto custa. Fica perto de quem edita os assistentes (decisão da fase 2).
 */
export function QualityPanel({ agentIds }: { agentIds: string[] }) {
  const [period, setPeriod] = useState<Period>("7d");
  const { data, isPending, isError, isPlaceholderData, refetch } = useAgentsQuality(period);

  return (
    <section
      aria-labelledby="qualidade-titulo"
      className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="qualidade-titulo" className="text-base font-semibold">
            Como cada assistente está indo
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Atendimentos de verdade, sem os testes. Para entender uma resposta específica, abra a conversa e use
            &quot;Como a IA respondeu&quot;.
          </p>
        </div>
        <div role="group" aria-label="Período" className="flex rounded-lg border p-0.5">
          {periods.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={period === p.value}
              onClick={() => setPeriod(p.value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                period === p.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {isPending ? (
        <Skeleton className="h-48 rounded-lg" aria-busy="true" aria-label="Carregando" />
      ) : isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 text-sm">
          Não foi possível carregar os números dos assistentes.
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <div aria-busy={isPlaceholderData} className={cn("flex flex-col gap-4", isPlaceholderData && "opacity-60")}>
          <QualityContent data={data} period={period} agentIds={agentIds} />
        </div>
      )}
    </section>
  );
}

function QualityContent({ data, period, agentIds }: { data: AgentsQuality; period: Period; agentIds: string[] }) {
  if (data.runs === 0) {
    return (
      <p className="rounded-lg bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
        Nenhum atendimento neste período.
      </p>
    );
  }
  const editable = new Set(agentIds);
  return (
    <>
      <p className="text-sm">
        <strong className="font-semibold">{formatInt(data.runs)}</strong>{" "}
        {data.runs === 1 ? "atendimento" : "atendimentos"}
        {" · "}
        <strong className="font-semibold">{formatBRL(data.costBrl)}</strong> em IA
        {data.version > 0 && <span className="text-muted-foreground"> · versão {data.version} no ar</span>}
      </p>

      {/* Celular: um cartão por assistente. Telas maiores: tabela. */}
      <ul aria-label="Assistentes" className="flex flex-col gap-3 md:hidden">
        {data.agents.map((a) => (
          <li
            key={a.id}
            className={cn("flex flex-col gap-2.5 rounded-lg border p-3.5", !a.live && "text-muted-foreground")}
          >
            <span className="flex flex-wrap items-center gap-2">
              {editable.has(a.id) ? (
                <Link
                  href={agentPath(a.id)}
                  className="font-semibold text-foreground underline-offset-2 hover:underline"
                >
                  {a.name}
                </Link>
              ) : (
                <span className="font-semibold">{a.name}</span>
              )}
              {!a.live && <Badge variant="neutral">Fora do ar</Badge>}
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {formatInt(a.runs)} {a.runs === 1 ? "atendimento" : "atendimentos"}
              </span>
            </span>
            <Resolution agent={a} minRuns={data.minRuns} period={period} />
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">Passou para a equipe</dt>
                <dd>
                  <HandoffSummary handoffs={a.handoffs} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Tempo</dt>
                <dd className="tabular-nums">
                  {a.runs ? `${formatMs(a.p50LatencyMs)} (lentos ${formatMs(a.p95LatencyMs)})` : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Custo</dt>
                <dd className="tabular-nums">{formatBRL(a.costBrl)}</dd>
              </div>
            </dl>
          </li>
        ))}
        <li className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3.5 text-sm">
          <span className="font-semibold">Recepção sozinha</span>
          <span className="text-xs text-muted-foreground">
            {formatInt(data.reception.runs)} atendimentos, {formatInt(data.reception.greeted)} cumprimentos ·{" "}
            {formatBRL(data.reception.costBrl)} das etapas em comum
          </span>
        </li>
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <caption className="sr-only">Números de cada assistente no período</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="border-b py-2 pr-3 font-semibold">
                Assistente
              </th>
              <th scope="col" className="border-b px-3 py-2 text-right font-semibold">
                Atendimentos
              </th>
              <th scope="col" className="border-b px-3 py-2 font-semibold">
                Resolveu sem a equipe
              </th>
              <th scope="col" className="border-b px-3 py-2 font-semibold">
                Passou para a equipe
              </th>
              <th scope="col" className="border-b px-3 py-2 text-right font-semibold">
                Tempo
              </th>
              <th scope="col" className="border-b py-2 pl-3 text-right font-semibold">
                Custo
              </th>
            </tr>
          </thead>
          <tbody>
            {data.agents.map((a) => (
              <tr key={a.id} className={cn("border-b align-top last:border-0", !a.live && "text-muted-foreground")}>
                <th scope="row" className="py-3 pr-3 text-left font-normal">
                  <span className="flex flex-wrap items-center gap-2">
                    {editable.has(a.id) ? (
                      <Link
                        href={agentPath(a.id)}
                        className="font-semibold text-foreground underline-offset-2 hover:underline"
                      >
                        {a.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{a.name}</span>
                    )}
                    {!a.live && <Badge variant="neutral">Fora do ar</Badge>}
                  </span>
                  {a.failures > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-xs text-warning">
                      <CircleAlert aria-hidden className="size-3.5" />
                      {a.failures === 1 ? "1 falha do modelo" : `${formatInt(a.failures)} falhas do modelo`}
                    </span>
                  )}
                </th>
                <td className="px-3 py-3 text-right tabular-nums">
                  {formatInt(a.runs)}
                  <span className="block text-xs text-muted-foreground">
                    {a.conversations === 1 ? "1 conversa" : `${formatInt(a.conversations)} conversas`}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <Resolution agent={a} minRuns={data.minRuns} period={period} />
                </td>
                <td className="px-3 py-3">
                  <HandoffSummary handoffs={a.handoffs} />
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {a.runs ? (
                    <>
                      {formatMs(a.p50LatencyMs)}
                      <span className="block text-xs whitespace-nowrap text-muted-foreground">
                        mais lentos {formatMs(a.p95LatencyMs)}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-3 pl-3 text-right tabular-nums">
                  {formatBRL(a.costBrl)}
                  {a.runs > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {formatBRL(a.costPerRun)} por atendimento
                    </span>
                  )}
                </td>
              </tr>
            ))}
            <tr className="bg-muted/40 align-top">
              <th scope="row" className="py-3 pr-3 text-left font-normal">
                <span className="font-semibold">Recepção sozinha</span>
                <span className="block text-xs text-muted-foreground">Sem chamar assistente</span>
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{formatInt(data.reception.runs)}</td>
              <td className="px-3 py-3 text-xs text-muted-foreground">
                {data.reception.greeted === 1 ? "1 cumprimento" : `${formatInt(data.reception.greeted)} cumprimentos`}
              </td>
              <td className="px-3 py-3">
                <HandoffSummary handoffs={data.reception.handoffs} />
              </td>
              <td className="px-3 py-3 text-right">—</td>
              <td className="py-3 pl-3 text-right tabular-nums">
                {formatBRL(data.reception.costBrl)}
                <span className="block text-xs text-muted-foreground">Recepção, busca e revisão de todos</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

function Resolution({ agent, minRuns, period }: { agent: Agent; minRuns: number; period: Period }) {
  if (!agent.runs) return <span className="text-muted-foreground">Sem atendimentos</span>;
  const few = agent.runs < minRuns;
  const change =
    agent.previousResolutionRate != null && !few
      ? Math.round((agent.resolutionRate - agent.previousResolutionRate) * 100)
      : 0;
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-2 w-20 overflow-hidden rounded-full bg-muted">
          <span
            className={cn("block h-full rounded-full", few ? "bg-muted-foreground/40" : "bg-primary")}
            style={{ width: formatPercent(agent.resolutionRate) }}
          />
        </span>
        <span className="tabular-nums">{formatPercent(agent.resolutionRate)}</span>
        {change !== 0 && (
          <span
            title={`${change > 0 ? "Subiu" : "Caiu"} ${Math.abs(change)} pontos em relação ${previousLabel[period]}`}
            className={cn(
              "inline-flex items-center text-xs whitespace-nowrap tabular-nums",
              change > 0 ? "text-success" : "text-danger",
            )}
          >
            {change > 0 ? <ArrowUp aria-hidden className="size-3" /> : <ArrowDown aria-hidden className="size-3" />}
            <span aria-hidden>{Math.abs(change)} pts</span>
            <span className="sr-only">
              {change > 0 ? "subiu" : "caiu"} {Math.abs(change)} pontos em relação {previousLabel[period]}
            </span>
          </span>
        )}
      </span>
      {few && <span className="text-xs text-muted-foreground">Poucos atendimentos para concluir</span>}
    </span>
  );
}

function HandoffSummary({ handoffs }: { handoffs: Handoffs }) {
  if (!handoffs.length) return <span className="text-muted-foreground">Nenhuma vez</span>;
  const total = handoffs.reduce((n, h) => n + h.count, 0);
  const [top, ...rest] = handoffs;
  return (
    <span className="flex flex-col gap-0.5">
      <span className="tabular-nums">{total === 1 ? "1 vez" : `${formatInt(total)} vezes`}</span>
      <span className="text-xs text-muted-foreground">
        Mais comum: {handoffKindLabel(top.reason)}
        {rest.length > 0 && ` (${top.count} de ${total})`}
      </span>
    </span>
  );
}
