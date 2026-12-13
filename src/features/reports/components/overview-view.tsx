"use client";

import { CircleAlert, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { routes } from "@/config/routes";
import { channelLabels, handoffReasonLabels } from "@/features/conversations/constants";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

import { fill } from "../colors";
import { formatCompact, formatDuration, formatInt, formatMs, formatPercent } from "../format";
import { useOverview } from "../hooks";
import type { Overview, Period } from "../types";
import { AlertsBar } from "./alerts-bar";
import { ChartCard, DataTable } from "./chart-card";
import { HandoffReasonsChart } from "./handoff-reasons-chart";
import { KpiTile } from "./kpi-tile";
import { LiveStrip } from "./live-strip";
import { TimelineChart } from "./timeline-chart";

const periods: { value: Period; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
];

export function OverviewView() {
  const [period, setPeriod] = useState<Period>("7d");
  const { data, isPending, isError, isPlaceholderData, refetch } = useOverview(period);

  return (
    <div className="flex flex-col gap-5">
      <AlertsBar />
      {/* "Agora" não depende do período: fica fora das abas. */}
      <LiveStrip />

      <div className="flex flex-col">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <PeriodTabs value={period} onChange={setPeriod} />
          {data && (
            <span className="pb-2.5 text-xs text-muted-foreground" aria-live="polite">
              {isPlaceholderData ? "Atualizando…" : `Dados de ${formatRelative(data.generatedAt)}`}
            </span>
          )}
        </div>

        <div
          role="tabpanel"
          id="painel-periodo"
          aria-labelledby={tabId(period)}
          // Canto de cima reto só embaixo da primeira aba, onde ela encosta. O fundo é o mesmo da aba ativa:
          // um tom entre a página e os cards, para os cards brancos se destacarem dentro do painel.
          className={cn("rounded-xl border bg-card/60 p-4 sm:p-5", period === periods[0].value && "rounded-tl-none")}
        >
          {isPending && <OverviewSkeleton />}

          {isError && (
            <div role="alert" className="flex flex-col items-start gap-3 text-sm">
              Não foi possível carregar o painel.
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Tentar de novo
              </Button>
            </div>
          )}

          {data && (
            <div
              className={cn("flex animate-reveal flex-col gap-5 transition-opacity", isPlaceholderData && "opacity-60")}
            >
              <Kpis data={data} />

              <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <ChartCard
                  title="Conversas por período"
                  description="Quantas o bot resolveu sozinho e quantas foram para a equipe."
                  legend={[
                    { label: "Bot resolveu", color: "bot" },
                    { label: "Transferidas para humano", color: "human" },
                  ]}
                  table={
                    <DataTable
                      headers={["Período", "Bot resolveu", "Transferidas", "Total"]}
                      rows={data.timeline.map((d) => [
                        d.label,
                        d.botResolved,
                        d.handedOff,
                        d.botResolved + d.handedOff,
                      ])}
                    />
                  }
                >
                  <TimelineChart data={data.timeline} />
                </ChartCard>

                <ChartCard
                  title="Transbordos por motivo"
                  description="Automático quando o bot decidiu, manual quando alguém da equipe transferiu."
                  legend={[
                    { label: "Automático", color: "auto" },
                    { label: "Manual", color: "human" },
                  ]}
                  table={
                    <DataTable
                      headers={["Motivo", "Automático", "Manual", "Total"]}
                      rows={data.handoffReasons.map((r) => [
                        handoffReasonLabels[r.reason],
                        r.auto,
                        r.manual,
                        r.auto + r.manual,
                      ])}
                    />
                  }
                >
                  <HandoffReasonsChart data={data.handoffReasons} />
                </ChartCard>
              </div>

              <AgentsCard agents={data.agents} />

              <div className="grid gap-5 xl:grid-cols-3">
                <TopDocumentsCard docs={data.knowledge.topDocuments} />
                <UnansweredCard items={data.knowledge.unanswered} />
                <ChannelsCard channels={data.channels} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const tabId = (period: Period) => `aba-periodo-${period}`;

/**
 * Abas de período coladas ao painel: a ativa tem o fundo e a borda do painel e cobre a linha de cima
 * dele, então parece uma pasta aberta. Setas, Home e End trocam de aba (padrão de abas da WAI-ARIA).
 */
function PeriodTabs({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const refs = useRef<Partial<Record<Period, HTMLButtonElement | null>>>({});

  const select = (index: number) => {
    const next = periods[(index + periods.length) % periods.length].value;
    onChange(next);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: periods.length - 1,
    };
    const target = moves[e.key];
    if (target === undefined) return;
    e.preventDefault();
    select(target);
  };

  return (
    <div role="tablist" aria-label="Período" className="flex">
      {periods.map((p, index) => {
        const active = p.value === value;
        return (
          <button
            key={p.value}
            ref={(el) => {
              refs.current[p.value] = el;
            }}
            id={tabId(p.value)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="painel-periodo"
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(p.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "relative min-h-11 cursor-pointer rounded-t-xl border border-b-0 px-5 text-[0.9375rem] transition-colors",
              "focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset",
              active
                ? // -mb-px + z-10: a aba cobre a borda de cima do painel e as duas viram uma peça só.
                  "z-10 -mb-px border-border bg-card/60 pb-px font-semibold text-foreground"
                : "border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

function Kpis({ data }: { data: Overview }) {
  const k = data.kpis;
  return (
    <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <KpiTile
        label="Conversas"
        value={formatInt(k.conversations.value)}
        current={k.conversations.value}
        previous={k.conversations.previous}
      />
      <KpiTile
        label="Resolvidas pelo bot"
        value={formatPercent(k.botResolutionRate.value)}
        current={k.botResolutionRate.value}
        previous={k.botResolutionRate.previous}
      />
      <KpiTile
        label="Transbordos"
        value={formatInt(k.handoffs.value)}
        current={k.handoffs.value}
        previous={k.handoffs.previous}
        hint={`${formatInt(k.handoffs.auto)} automáticos · ${formatInt(k.handoffs.manual)} manuais`}
      />
      <KpiTile
        label="Tempo até alguém assumir"
        value={formatDuration(k.medianTimeToAssumeSec.value)}
        current={k.medianTimeToAssumeSec.value}
        previous={k.medianTimeToAssumeSec.previous}
        hint="Mediana"
      />
      <KpiTile
        label="Primeira resposta do bot"
        value={formatMs(k.p95FirstResponseMs.value)}
        current={k.p95FirstResponseMs.value}
        previous={k.p95FirstResponseMs.previous}
        hint="p95"
      />
      <KpiTile
        label="Execuções com falha"
        value={formatInt(k.failedRuns.value)}
        current={k.failedRuns.value}
        previous={k.failedRuns.previous}
      />
    </section>
  );
}

function AgentsCard({ agents }: { agents: Overview["agents"] }) {
  return (
    <ChartCard title="Agentes" description="Uso, resolução e desempenho de cada agente publicado.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs tracking-wide text-muted-foreground uppercase">
              <th className="border-b py-2 pr-3 font-semibold">Agente</th>
              <th className="border-b px-3 py-2 text-right font-semibold">Conversas</th>
              <th className="border-b px-3 py-2 font-semibold">Resolução</th>
              <th className="border-b px-3 py-2 text-right font-semibold">Latência p50</th>
              <th className="border-b px-3 py-2 text-right font-semibold">Latência p95</th>
              <th className="border-b px-3 py-2 text-right font-semibold">Falhas</th>
              <th className="border-b py-2 pl-3 text-right font-semibold">Tokens</th>
            </tr>
          </thead>
          <tbody>
            {agents.map((a) => (
              <tr key={a.id} className="border-b last:border-0">
                <td className="py-3 pr-3">
                  <span className="font-semibold">{a.name}</span>{" "}
                  <span className="text-muted-foreground">{a.version}</span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{formatInt(a.conversations)}</td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-24 overflow-hidden rounded-full" style={fill("track")} aria-hidden="true">
                      <span
                        className="block h-full rounded-full"
                        style={{ ...fill("bot"), width: formatPercent(a.resolutionRate) }}
                      />
                    </span>
                    <span className="tabular-nums">{formatPercent(a.resolutionRate)}</span>
                  </span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{formatMs(a.p50LatencyMs)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatMs(a.p95LatencyMs)}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {a.failures > 0 ? (
                    <span className="inline-flex items-center gap-1 text-warning">
                      <CircleAlert aria-hidden="true" className="size-3.5" />
                      {formatInt(a.failures)}
                    </span>
                  ) : (
                    "0"
                  )}
                </td>
                <td className="py-3 pl-3 text-right tabular-nums">{formatCompact(a.tokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

function TopDocumentsCard({ docs }: { docs: Overview["knowledge"]["topDocuments"] }) {
  const max = Math.max(...docs.map((d) => d.citations), 1);
  return (
    <ChartCard title="Conhecimento mais usado" description="Documentos citados como fonte nas respostas.">
      <ol className="flex flex-col gap-3">
        {docs.map((d) => (
          <li key={d.id} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">
                <span className="font-semibold">{d.title}</span>{" "}
                <span className="text-muted-foreground">· {d.base}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatInt(d.citations)}</span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full" style={fill("track")} aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{ ...fill("bot"), width: `${(d.citations / max) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ol>
    </ChartCard>
  );
}

function UnansweredCard({ items }: { items: Overview["knowledge"]["unanswered"] }) {
  return (
    <ChartCard
      title="Perguntas sem resposta"
      description="O bot não achou base e transferiu. Cada uma é uma lacuna no conhecimento."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href={routes.knowledge}>Adicionar conhecimento</Link>
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {items.map((q) => (
          <li key={q.question} className="flex items-start gap-3 py-2.5 first:pt-0">
            <MessageCircleQuestion aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm">{q.question}</span>
              <span className="text-xs text-muted-foreground">Última vez {formatRelative(q.lastAt)}</span>
            </span>
            <Badge variant="neutral" className="tabular-nums">
              {formatInt(q.count)}×
            </Badge>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

function ChannelsCard({ channels }: { channels: Overview["channels"] }) {
  return (
    <ChartCard title="Canais" description="Volume e erros de entrega ou de webhook.">
      <ul className="flex flex-col divide-y">
        {channels.map((c) => (
          <li key={c.channel} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0">
            <span className="font-semibold">{channelLabels[c.channel]}</span>
            <span className="flex items-center gap-4">
              <span className="tabular-nums">{formatInt(c.conversations)} conversas</span>
              {c.errors > 0 ? (
                <Badge variant="warning">
                  <CircleAlert aria-hidden="true" />
                  {formatInt(c.errors)} {c.errors === 1 ? "erro" : "erros"}
                </Badge>
              ) : (
                <Badge variant="success">Sem erros</Badge>
              )}
            </span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Carregando painel">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}
