"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Eye, History, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { routes } from "@/config/routes";
import { formatBRL } from "@/features/ai/format";
import { useBases } from "@/features/knowledge/hooks";
import { handoffKindLabel } from "@/features/reports/constants";
import { formatInt, formatMs, formatPercent } from "@/features/reports/format";
import { useVersionsQuality } from "@/features/reports/hooks";
import type { VersionQuality } from "@/features/reports/types";
import { errorMessage } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useAgentsConfig, useRestoreVersion, useVersion, useVersions } from "../hooks";
import { useSeenDraft } from "../use-concurrent-draft";
import type { AgentsVersion, VersionSummary } from "../types";
import { compareWithLive, describeChanges, type Comparison } from "../versions";

/**
 * Histórico das versões colocadas no ar: o que cada uma mudou, o conteúdo inteiro de cada uma e a
 * opção de voltar para uma delas. Voltar carrega a versão no rascunho; só vale no atendimento
 * depois de colocar no ar, e isso cria uma versão nova (o histórico nunca é reescrito).
 */
export function VersionsScreen() {
  const versions = useVersions();
  const config = useAgentsConfig();
  // Os números são um extra: se falharem, o histórico continua funcionando sem eles.
  const quality = useVersionsQuality();
  const stats = new Map((quality.data ?? []).map((q) => [q.version, q]));
  const [viewing, setViewing] = useState<number | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  const current = versions.data?.find((v) => v.current)?.version ?? null;

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <Button asChild variant="ghost" size="sm" className="w-fit">
        <Link href={routes.agents}>
          <ArrowLeft aria-hidden="true" />
          Voltar para Agentes
        </Link>
      </Button>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Histórico de versões</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Cada vez que você coloca as mudanças no ar, uma versão fica guardada. Veja o que mudou em cada uma e, se
          precisar, volte para uma versão anterior.
        </p>
      </header>

      {versions.isPending ? (
        <Skeleton className="h-72 rounded-xl" aria-busy="true" />
      ) : versions.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5 text-sm">
          <span>
            Não foi possível carregar o histórico.{" "}
            <span className="text-muted-foreground">{errorMessage(versions.error)}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => versions.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : !versions.data.length ? (
        <EmptyState
          icon={History}
          title="Nenhuma versão ainda"
          description="O histórico começa quando você coloca os agentes no ar pela primeira vez."
        />
      ) : (
        <ol aria-label="Versões" className="flex animate-reveal flex-col gap-3">
          {versions.data.map((summary, index) => (
            <VersionItem
              key={summary.version}
              summary={summary}
              first={index === versions.data.length - 1}
              until={versions.data[index - 1]?.publishedAt ?? null}
              stats={quality.isSuccess ? (stats.get(summary.version) ?? null) : undefined}
              onView={() => setViewing(summary.version)}
              onRestore={() => setRestoring(summary.version)}
            />
          ))}
        </ol>
      )}

      <VersionDialog version={viewing} current={current} onClose={() => setViewing(null)} />
      <RestoreDialog
        version={restoring}
        pendingChanges={config.data?.pendingChanges ?? 0}
        draftRevision={config.data?.draftRevision ?? ""}
        onClose={() => setRestoring(null)}
      />
    </div>
  );
}

function VersionItem({
  summary,
  first,
  until,
  stats,
  onView,
  onRestore,
}: {
  summary: VersionSummary;
  first: boolean;
  /** Quando a versão seguinte entrou no ar (null: esta é a atual). */
  until: string | null;
  /** undefined: números ainda carregando ou indisponíveis; null: a versão nunca atendeu. */
  stats: VersionQuality | null | undefined;
  onView: () => void;
  onRestore: () => void;
}) {
  const label = `Versão ${summary.version}`;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{label}</h2>
          {summary.current && <Badge variant="success">No ar</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          {formatDateTime(summary.publishedAt)} por {summary.publishedBy} · {timeLive(summary.publishedAt, until)}
        </p>
        <ul className="flex flex-col gap-0.5 text-sm leading-relaxed">
          {describeChanges(summary.changes, first).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {stats !== undefined && <VersionStats stats={stats} />}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onView} aria-label={`Ver a ${label.toLowerCase()}`}>
          <Eye aria-hidden="true" />
          Ver
        </Button>
        {!summary.current && (
          <Button variant="outline" size="sm" onClick={onRestore} aria-label={`Voltar para a ${label.toLowerCase()}`}>
            <RotateCcw aria-hidden="true" />
            Voltar para esta
          </Button>
        )}
      </div>
    </li>
  );
}

/** "No ar há 3 dias" (versão atual) ou "Ficou no ar 6 dias". */
export function timeLive(from: string, until: string | null, now = Date.now()) {
  const ms = (until ? new Date(until).getTime() : now) - new Date(from).getTime();
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  const span =
    hours < 1
      ? "menos de 1 hora"
      : days < 1
        ? `${hours} ${hours === 1 ? "hora" : "horas"}`
        : `${days} ${days === 1 ? "dia" : "dias"}`;
  return until ? `ficou no ar ${span}` : `no ar há ${span}`;
}

/** Como a versão se saiu enquanto esteve no ar. */
function VersionStats({ stats }: { stats: VersionQuality | null }) {
  if (!stats || stats.runs === 0) {
    return <p className="text-xs text-muted-foreground">Nenhum atendimento enquanto esteve no ar.</p>;
  }
  const change = stats.resolutionChange;
  const [top] = stats.handoffs;
  return (
    <div className="mt-1 flex flex-col gap-1.5 rounded-lg bg-muted/50 px-3 py-2.5 text-sm">
      {!stats.enough && (
        <p className="text-xs text-muted-foreground">
          Ainda é cedo para comparar: {stats.runs === 1 ? "1 atendimento" : `${formatInt(stats.runs)} atendimentos`}.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted-foreground">Resolveu sem a equipe</dt>
          <dd className="flex flex-wrap items-center gap-x-1.5 font-medium tabular-nums">
            {formatPercent(stats.resolutionRate)}
            {change != null && change !== 0 && (
              <span
                className={cn(
                  "inline-flex items-center text-xs whitespace-nowrap",
                  change > 0 ? "text-success" : "text-danger",
                )}
              >
                {change > 0 ? <ArrowUp aria-hidden className="size-3" /> : <ArrowDown aria-hidden className="size-3" />}
                <span aria-hidden>{formatInt(Math.abs(Math.round(change)))} pts</span>
                <span className="sr-only">
                  {change > 0 ? "subiu" : "caiu"} {formatInt(Math.abs(Math.round(change)))} pontos em relação à versão
                  anterior
                </span>
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Atendimentos</dt>
          <dd className="font-medium tabular-nums">{formatInt(stats.runs)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Tempo</dt>
          <dd className="font-medium tabular-nums">
            {formatMs(stats.p50LatencyMs)}
            <span className="text-xs font-normal text-muted-foreground"> (lentos {formatMs(stats.p95LatencyMs)})</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Custo</dt>
          <dd className="font-medium tabular-nums">
            {formatBRL(stats.costBrl)}
            <span className="text-xs font-normal text-muted-foreground"> ({formatBRL(stats.costPerRun)} cada)</span>
          </dd>
        </div>
      </dl>
      {top && (
        <p className="text-xs text-muted-foreground">
          Passou para a equipe {stats.handoffs.reduce((n, h) => n + h.count, 0)} vezes. Mais comum:{" "}
          {handoffKindLabel(top.reason)}.
        </p>
      )}
    </div>
  );
}

const comparisonLabels: Record<Comparison, string> = {
  same: "Igual ao que está no ar",
  different: "Diferente do que está no ar",
  absent: "Não está no ar",
};

const comparisonBadge = { same: "neutral", different: "warning", absent: "info" } as const;

/** Conteúdo inteiro de uma versão, comparado bloco a bloco com a que está no ar. */
function VersionDialog({
  version,
  current,
  onClose,
}: {
  version: number | null;
  current: number | null;
  onClose: () => void;
}) {
  const selected = useVersion(version);
  // A versão no ar só é buscada para comparar com outra.
  const live = useVersion(version !== null && version !== current ? current : null);
  const comparison =
    selected.data && live.data && selected.data.version !== current ? compareWithLive(selected.data, live.data) : null;

  return (
    <Dialog open={version !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Versão {version}</DialogTitle>
          <DialogDescription>
            {selected.data
              ? `Colocada no ar em ${formatDateTime(selected.data.publishedAt)} por ${selected.data.publishedBy}.`
              : "Como a Recepção e os assistentes estavam nesta versão."}
          </DialogDescription>
        </DialogHeader>
        {selected.isPending ? (
          <Skeleton className="h-64 rounded-lg" aria-busy="true" />
        ) : selected.isError ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {errorMessage(selected.error)}
          </p>
        ) : (
          <VersionContent version={selected.data} comparison={comparison} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function VersionContent({
  version,
  comparison,
}: {
  version: AgentsVersion;
  comparison: ReturnType<typeof compareWithLive> | null;
}) {
  const bases = useBases();
  const names = new Map((bases.data ?? []).map((b) => [b.id, b.name]));
  const { router } = version;
  return (
    <div className="flex max-h-[60dvh] flex-col gap-5 overflow-y-auto pr-1 text-sm">
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Regras de conduta e Recepção</h3>
          {comparison && (
            <Badge variant={comparisonBadge[comparison.router]}>{comparisonLabels[comparison.router]}</Badge>
          )}
        </div>
        <p className="leading-relaxed whitespace-pre-line text-muted-foreground">{router.guidelines}</p>
        <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          <Fact label="Certeza mínima">{Math.round(router.confidenceThreshold * 100)}%</Fact>
          <Fact label="Assuntos por mensagem">{router.maxIntentsPerMessage}</Fact>
          <Fact label="Quando não entende">
            {router.fallback === "ask" ? "Pergunta ao cliente" : "Passa para a equipe"}
          </Fact>
          <Fact label="Revisão das respostas">{router.reviewAnswers ? "Ligada" : "Desligada"}</Fact>
        </dl>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">
          Assistentes <span className="font-normal text-muted-foreground">· {version.specialists.length}</span>
        </h3>
        <ul className="flex flex-col divide-y rounded-lg border">
          {version.specialists.map((agent) => {
            const state = comparison?.specialists.get(agent.id);
            return (
              <li key={agent.id} className="flex flex-col gap-1.5 px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{agent.name}</span>
                  {!agent.active && <Badge variant="neutral">Desativado</Badge>}
                  {state && <Badge variant={comparisonBadge[state]}>{comparisonLabels[state]}</Badge>}
                </div>
                <p className="text-muted-foreground">{agent.intent}</p>
                <p className="text-xs text-muted-foreground">
                  {agent.baseIds.length
                    ? `Consulta: ${agent.baseIds.map((id) => names.get(id) ?? "base removida").join(", ")}`
                    : "Sem bases para consultar"}
                </p>
                <details className="text-xs">
                  <summary className="w-fit cursor-pointer text-primary">Como ele age com o cliente</summary>
                  <p className="mt-1.5 leading-relaxed whitespace-pre-line">{agent.instructions}</p>
                </details>
              </li>
            );
          })}
        </ul>
        {comparison && comparison.onlyLive.length > 0 && (
          <p className="text-xs text-muted-foreground">
            No ar agora, mas não nesta versão: {comparison.onlyLive.join(", ")}.
          </p>
        )}
      </section>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

/** Voltar para uma versão: carrega no rascunho; o atendimento só muda ao colocar no ar. */
function RestoreDialog({
  version,
  pendingChanges,
  draftRevision,
  onClose,
}: {
  version: number | null;
  pendingChanges: number;
  /** A marca do rascunho: se alguém mudar o rascunho com esta confirmação aberta, a API recusa. */
  draftRevision: string;
  onClose: () => void;
}) {
  const restore = useRestoreVersion();
  const navigate = useRouter();
  const seen = useSeenDraft(version !== null, draftRevision, restore.error);

  function close() {
    restore.reset();
    onClose();
  }

  return (
    <Dialog open={version !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Voltar para a versão {version}?</DialogTitle>
          <DialogDescription>
            O rascunho passa a ser igual a esta versão. Os clientes continuam sendo atendidos como agora até você
            colocar as mudanças no ar, o que cria uma versão nova.
          </DialogDescription>
        </DialogHeader>
        {pendingChanges > 0 && (
          <p className="rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning">
            {pendingChanges === 1
              ? "Há 1 mudança que ainda não foi ao ar. Ela será substituída."
              : `Há ${pendingChanges} mudanças que ainda não foram ao ar. Elas serão substituídas.`}
          </p>
        )}
        {restore.error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {errorMessage(restore.error)}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button
            loading={restore.isPending}
            onClick={() =>
              version !== null &&
              restore.mutate(
                { version, draftRevision: seen },
                {
                  onSuccess: () => {
                    onClose();
                    navigate.push(routes.agents);
                  },
                },
              )
            }
          >
            {restore.isPending ? "Voltando…" : "Voltar para esta versão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
