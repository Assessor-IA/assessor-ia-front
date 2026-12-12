"use client";

import { ChevronDown, ScanSearch } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { routes } from "@/config/routes";
import { formatBRL, formatTokens } from "@/features/ai/format";
import { useKnowledgeUi } from "@/features/knowledge/store";
import { errorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

import { handoffKindLabel } from "../constants";
import { useConversationRuns } from "../hooks";
import type { RunInsight } from "../types";

const outcomeLabels: Record<string, string> = {
  answered: "Respondeu com as bases",
  asked: "Pediu mais detalhes ao cliente",
  greeted: "Respondeu a um cumprimento",
  handoff: "Passou para a equipe",
};

/** Nome de cada etapa pelo molde de prompt (decisão 0022); sem molde, pela etapa da tela de IA. */
const promptLabels: Record<string, string> = {
  recepcao: "Recepção",
  busca: "Preparar a busca",
  assistente: "Assistente",
  junta: "Juntar as respostas",
  revisao: "Revisão",
};
const stageLabels: Record<string, string> = {
  router: "Recepção",
  specialists: "Assistente",
  embeddings: "Busca nas bases",
  ocr: "Leitura de imagem",
  audio: "Transcrição do áudio",
};

const seconds = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const formatLatency = (ms: number) => (ms < 1000 ? `${ms} ms` : `${seconds.format(ms / 1000)} s`);
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Botão "Como a IA respondeu" e o raio-x da resposta, aberto logo abaixo do balão. */
export function RunInsightToggle({ conversationId, runId }: { conversationId: string; runId: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ScanSearch aria-hidden className="size-3.5" />
        Como a IA respondeu
        <ChevronDown
          aria-hidden
          className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")}
        />
      </button>
      {open && (
        <div id={panelId} className="w-full min-w-[min(100%,22rem)]">
          <RunInsightPanel conversationId={conversationId} runId={runId} />
        </div>
      )}
    </>
  );
}

function RunInsightPanel({ conversationId, runId }: { conversationId: string; runId: string }) {
  const runs = useConversationRuns(conversationId, true);
  const found = runs.data?.some((r) => r.id === runId) ?? false;
  // Resposta mais nova que a lista em cache: busca de novo uma vez.
  const retried = useRef(false);
  const { data, isFetching, refetch } = runs;
  useEffect(() => {
    if (data && !found && !isFetching && !retried.current) {
      retried.current = true;
      void refetch();
    }
  }, [data, found, isFetching, refetch]);

  if (runs.isPending) return <Skeleton className="h-40 w-full rounded-xl" aria-busy="true" aria-label="Carregando" />;
  if (runs.isError) {
    return (
      <p role="alert" className="rounded-xl border bg-card px-3.5 py-3 text-sm text-danger">
        Não foi possível carregar o raio-x. {errorMessage(runs.error)}
      </p>
    );
  }
  const run = runs.data.find((r) => r.id === runId);
  if (!run) {
    return (
      <p className="rounded-xl border bg-card px-3.5 py-3 text-sm text-muted-foreground">
        Não há detalhes deste atendimento.
      </p>
    );
  }
  return <RunDetails run={run} />;
}

function RunDetails({ run }: { run: RunInsight }) {
  const names = new Map(run.intents.map((i) => [i.agentId, i.agentName]));
  const outcome = outcomeLabels[run.outcome] ?? run.outcome;
  const handoff = run.handoff ? handoffKindLabel(run.handoff) : null;

  return (
    <section
      aria-label="Raio-x da resposta"
      className="flex flex-col gap-3.5 rounded-xl border bg-card p-3.5 text-left text-sm shadow-xs"
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Fact label="Resultado" wide>
          {outcome}
          {handoff && <span className="text-muted-foreground"> ({handoff})</span>}
        </Fact>
        <Fact label="Versão no ar">{run.version != null ? `v${run.version}` : "Rascunho"}</Fact>
        <Fact label="Demora">{formatLatency(run.latencyMs)}</Fact>
        <Fact label="Custo">{formatBRL(run.costBrl)}</Fact>
        <Fact label="Tokens">{formatTokens(run.tokens)}</Fact>
      </dl>

      {run.error && (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">Erro no atendimento: {run.error}</p>
      )}

      <div className="flex flex-col gap-1.5">
        <h4 className="text-xs font-semibold text-muted-foreground">O que a Recepção entendeu</h4>
        {run.intents.length ? (
          <ul className="flex flex-col gap-1.5">
            {run.intents.map((i) => (
              <li key={i.agentId} className="flex flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{i.agentName}</span>
                  {i.selected ? <Badge variant="success">Chamado</Badge> : <Badge variant="neutral">Não chamado</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {percent(i.confidence)} de certeza
                  </span>
                </span>
                <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className={cn("block h-full rounded-full", i.selected ? "bg-primary" : "bg-muted-foreground/40")}
                    style={{ width: percent(i.confidence) }}
                  />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum assunto: a própria Recepção respondeu.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <h4 className="text-xs font-semibold text-muted-foreground">Documentos usados</h4>
        {run.documents.length ? (
          <ul className="flex flex-col gap-1">
            {run.documents.map((d) => (
              <li key={d.id}>
                {d.title && d.baseId ? (
                  <Link
                    href={routes.knowledge}
                    onClick={() => useKnowledgeUi.setState({ baseId: d.baseId!, selectedDocId: d.id })}
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    {d.title}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Documento removido</span>
                )}
                {d.base && <span className="text-xs text-muted-foreground"> · {d.base}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum documento citado.</p>
        )}
      </div>

      {run.calls.length > 0 && (
        <details className="group">
          <summary className="w-fit cursor-pointer text-xs font-semibold text-muted-foreground">
            Etapas ({run.calls.length})
          </summary>
          <ol className="mt-2 flex flex-col divide-y rounded-lg border">
            {run.calls.map((c, index) => {
              const name = c.prompt?.split("@")[0];
              const label = (name && promptLabels[name]) ?? stageLabels[c.stage] ?? c.stage;
              const agent = c.agentId ? names.get(c.agentId) : null;
              return (
                <li key={index} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 font-medium">
                    {label}
                    {agent && label === "Assistente" ? ` · ${agent}` : ""}
                  </span>
                  <span className="text-muted-foreground">{c.modelId}</span>
                  <span className="tabular-nums">{formatLatency(c.latencyMs)}</span>
                  <span className="tabular-nums">{formatBRL(c.costBrl)}</span>
                  {c.isFallback && <Badge variant="warning">Modelo reserva</Badge>}
                  {c.error && <Badge variant="danger">Falhou: {c.error}</Badge>}
                </li>
              );
            })}
          </ol>
        </details>
      )}

      <p className="text-xs text-muted-foreground">
        Só o caminho e os números. O texto do cliente e os trechos dos documentos não aparecem aqui.
      </p>
    </section>
  );
}

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col", wide && "col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
