"use client";

import { FileImage, FileText, NotebookPen, SearchX } from "lucide-react";
import { useEffect } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/features/auth/components/can";
import { Skeleton } from "@/components/ui/skeleton";
import { formatZoned } from "@/lib/datetime";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

import { fileTypeLabels, statusBadge, statusLabels } from "../constants";
import { useDocuments } from "../hooks";
import { useKnowledgeUi } from "../store";
import type { KnowledgeDocument } from "../types";
import { useCompanyTimeZone } from "./use-company-timezone";

export function DocumentsTable() {
  const baseId = useKnowledgeUi((s) => s.baseId);
  const selectedId = useKnowledgeUi((s) => s.selectedDocId);
  const selectDoc = useKnowledgeUi((s) => s.selectDoc);
  const openAdd = useKnowledgeUi((s) => s.openAdd);
  const { data, isPending, isError, isFetching, refetch } = useDocuments(baseId);

  // Abre o primeiro documento quando nada está selecionado (ou o selecionado sumiu do filtro).
  // Espera a lista recarregar: logo depois de enviar, o documento novo já está selecionado,
  // mas ainda não chegou na lista, e não pode ser trocado pelo primeiro.
  useEffect(() => {
    if (!data?.length || isFetching) return;
    if (!selectedId || !data.some((d) => d.id === selectedId)) selectDoc(data[0].id);
  }, [data, isFetching, selectedId, selectDoc]);

  if (isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5 text-sm">
        Não foi possível carregar os documentos.
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  if (!data.length) {
    return (
      <EmptyState
        icon={SearchX}
        title="Nenhum documento nesta base"
        description="Envie um arquivo ou escreva uma explicação. Os agentes só respondem com base no que estiver aqui."
        action={
          <Can permission="knowledge:manage">
            <Button variant="outline" onClick={() => openAdd("file")}>
              Adicionar conhecimento
            </Button>
          </Can>
        }
      />
    );
  }

  return (
    <div className="animate-reveal overflow-x-auto rounded-xl border bg-card">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Documentos. Selecione um para ver os detalhes.</caption>
        <thead>
          <tr className="bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th className="px-4 py-3 font-semibold">Documento</th>
            <th className="hidden px-3 py-3 font-semibold sm:table-cell">Validade</th>
            <th className="px-3 py-3 font-semibold">Situação</th>
            <th className="hidden px-4 py-3 text-right font-semibold md:table-cell">Atualizado</th>
          </tr>
        </thead>
        <tbody>
          {data.map((doc) => (
            <Row key={doc.id} doc={doc} selected={doc.id === selectedId} onSelect={() => selectDoc(doc.id)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ doc, selected, onSelect }: { doc: KnowledgeDocument; selected: boolean; onSelect: () => void }) {
  const timeZone = useCompanyTimeZone();
  const Icon = doc.origin === "text" ? NotebookPen : doc.fileType === "image" ? FileImage : FileText;

  return (
    <tr
      onClick={onSelect}
      className={cn(
        "cursor-pointer border-t transition-colors hover:bg-secondary/50",
        selected && "bg-accent hover:bg-accent",
      )}
    >
      <td className="px-4 py-3">
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected ? "true" : undefined}
          className="flex w-full cursor-pointer items-start gap-3 rounded-md text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold">{doc.title}</span>
            <span className="text-xs text-muted-foreground">
              {doc.baseName} · {doc.origin === "text" ? "texto" : fileTypeLabels[doc.fileType ?? "pdf"]} · v
              {doc.version}
            </span>
          </span>
        </button>
      </td>
      <td className="hidden px-3 py-3 text-xs leading-relaxed text-muted-foreground sm:table-cell">
        {doc.validFrom || doc.validUntil ? (
          <>
            {doc.validFrom ? formatZoned(doc.validFrom, timeZone) : "Desde já"}
            <br />
            até {doc.validUntil ? formatZoned(doc.validUntil, timeZone) : "sem prazo"}
          </>
        ) : (
          "Sem validade"
        )}
      </td>
      <td className="px-3 py-3">
        <span className="flex flex-col items-start gap-1.5">
          <Badge variant={statusBadge[doc.status]}>{statusLabels[doc.status]}</Badge>
          {doc.suspiciousChunks > 0 && doc.status !== "error" && (
            <Badge variant="warning">
              {doc.suspiciousChunks === 1 ? "1 trecho fora" : `${doc.suspiciousChunks} trechos fora`}
            </Badge>
          )}
          {doc.status === "processing" && doc.progress !== null && (
            <span
              role="progressbar"
              aria-label={`Processando ${doc.title}`}
              aria-valuenow={Math.round(doc.progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary"
            >
              <span
                className="block h-full rounded-full bg-info transition-[width]"
                style={{ width: `${doc.progress * 100}%` }}
              />
            </span>
          )}
        </span>
      </td>
      <td className="hidden px-4 py-3 text-right text-xs text-muted-foreground md:table-cell">
        {formatRelative(doc.updatedAt)}
        <br />
        {doc.updatedBy}
      </td>
    </tr>
  );
}
