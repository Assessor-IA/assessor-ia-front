"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, CircleAlert, FileSearch, LoaderCircle, ShieldAlert } from "lucide-react";
import { useForm } from "react-hook-form";

import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePermission } from "@/features/auth/hooks";
import { formatZoned, isoToZonedInput, zonedInputToIso } from "@/lib/datetime";
import { cn } from "@/lib/utils";

import { fileTypeLabels, stageKeys, stageLabel, statusBadge, statusHelp, statusLabels } from "../constants";
import { useDocuments, useReprocess, useSetActive, useUpdateValidity } from "../hooks";
import { useKnowledgeUi } from "../store";
import { validityInputSchema, type KnowledgeDocument, type ValidityInput } from "../types";
import { formatBytes } from "./format";
import { useCompanyTimeZone } from "./use-company-timezone";
import { timeZoneLabel, ValidityFields } from "./validity-fields";

export function DocumentDetails() {
  const baseId = useKnowledgeUi((s) => s.baseId);
  const selectedId = useKnowledgeUi((s) => s.selectedDocId);
  const { data } = useDocuments(baseId);
  const doc = data?.find((d) => d.id === selectedId);

  if (!doc) {
    return <EmptyState icon={FileSearch} title="Selecione um documento" description="Os detalhes aparecem aqui." />;
  }

  // A key reinicia o formulário ao trocar de documento ou quando a validade salva muda.
  return <Details key={`${doc.id}:${doc.validFrom}:${doc.validUntil}`} doc={doc} />;
}

function Details({ doc }: { doc: KnowledgeDocument }) {
  const timeZone = useCompanyTimeZone();
  const updateValidity = useUpdateValidity(doc.id);
  const setActive = useSetActive(doc.id);
  const reprocess = useReprocess(doc.id);
  const canManage = usePermission("knowledge:manage");

  const defaults = {
    validFrom: isoToZonedInput(doc.validFrom, timeZone),
    validUntil: isoToZonedInput(doc.validUntil, timeZone),
  };
  const form = useForm<ValidityInput>({ resolver: zodResolver(validityInputSchema), defaultValues: defaults });

  const onSave = form.handleSubmit((values) => {
    updateValidity.mutate(
      {
        validFrom: zonedInputToIso(values.validFrom, timeZone),
        validUntil: zonedInputToIso(values.validUntil, timeZone),
      },
      {
        onSuccess: (saved) =>
          form.reset({
            validFrom: isoToZonedInput(saved.validFrom, timeZone),
            validUntil: isoToZonedInput(saved.validUntil, timeZone),
          }),
      },
    );
  });

  const meta = [
    doc.origin === "text" ? "Texto escrito no painel" : `Arquivo ${fileTypeLabels[doc.fileType ?? "pdf"]}`,
    doc.sizeBytes ? formatBytes(doc.sizeBytes) : null,
    doc.pages ? `${doc.pages} ${doc.pages === 1 ? "página" : "páginas"}` : null,
    doc.chunks ? `${doc.chunks} trechos` : null,
  ].filter(Boolean);

  return (
    <aside aria-labelledby="doc-titulo" className="flex flex-col gap-5 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-2">
        <Badge variant={statusBadge[doc.status]}>{statusLabels[doc.status]}</Badge>
        <h2 id="doc-titulo" className="text-lg leading-snug font-semibold break-words">
          {doc.title} <span className="font-normal text-muted-foreground">v{doc.version}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          {doc.baseName} · {meta.join(" · ")}
        </p>
        <p className="text-sm leading-relaxed">{statusHelp[doc.status]}</p>
      </header>

      {doc.errorMessage && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-danger/25 bg-danger-soft p-3.5 text-sm text-danger"
        >
          <span className="flex gap-2">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {doc.errorMessage}
          </span>
          {canManage && (
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => reprocess.mutate()}
              loading={reprocess.isPending}
            >
              Reprocessar
            </Button>
          )}
        </div>
      )}

      {doc.suspiciousChunks > 0 && doc.status !== "error" && <SuspiciousNotice count={doc.suspiciousChunks} />}

      <Steps doc={doc} />

      {canManage ? (
        <>
          <form onSubmit={onSave} noValidate className="flex flex-col gap-3 border-t pt-5">
            <ValidityFields
              register={form.register}
              errors={form.formState.errors}
              timeZoneLabel={timeZoneLabel(timeZone)}
              idPrefix="doc"
            />
            <Button
              type="submit"
              variant="outline"
              className="self-start"
              disabled={!form.formState.isDirty}
              loading={updateValidity.isPending}
            >
              {updateValidity.isPending ? "Salvando…" : "Salvar validade"}
            </Button>
          </form>

          <div className="flex flex-col gap-2 border-t pt-5">
            {doc.status === "inactive" ? (
              <Button variant="outline" onClick={() => setActive.mutate(true)} loading={setActive.isPending}>
                Reativar documento
              </Button>
            ) : (
              <Button
                variant="outline"
                className="border-danger/40 text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => setActive.mutate(false)}
                disabled={doc.status === "processing"}
                loading={setActive.isPending}
              >
                Desativar documento
              </Button>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Desativar tira o documento das respostas na hora e mantém o histórico. Dá para reativar depois.
            </p>
          </div>
        </>
      ) : (
        <ReadOnlyValidity doc={doc} timeZone={timeZone} />
      )}
    </aside>
  );
}

/** Etapas do processamento: concluídas, a atual e as que faltam. */
function Steps({ doc }: { doc: KnowledgeDocument }) {
  const order: readonly string[] = stageKeys;
  const failedAt = doc.stage === "failed" ? "extracting" : null;
  const currentIndex =
    doc.stage === "done"
      ? order.length
      : doc.stage === "failed"
        ? order.indexOf("extracting")
        : order.indexOf(doc.stage);

  return (
    <section aria-labelledby="etapas" className="flex flex-col gap-3">
      <h3 id="etapas" className="text-sm font-semibold">
        Processamento
      </h3>
      <ol className="flex flex-col gap-2.5">
        {stageKeys.map((key, i) => {
          const state =
            failedAt === key ? "failed" : i < currentIndex ? "done" : i === currentIndex ? "current" : "pending";
          return (
            <li key={key} className="flex items-center gap-3 text-sm">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                  state === "done" && "border-primary bg-primary text-primary-foreground",
                  state === "current" && "border-info text-info",
                  state === "failed" && "border-destructive bg-danger-soft text-danger",
                  state === "pending" && "border-input text-muted-foreground",
                )}
              >
                {state === "done" && <Check aria-hidden="true" className="size-3.5" />}
                {state === "current" && (
                  <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
                )}
                {state === "failed" && <CircleAlert aria-hidden="true" className="size-3.5" />}
              </span>
              <span className={cn(state === "pending" && "text-muted-foreground")}>
                {stageLabel(key, doc.origin, doc.fileType)}
              </span>
              <span className="sr-only">
                {state === "done"
                  ? "concluído"
                  : state === "current"
                    ? "em andamento"
                    : state === "failed"
                      ? "falhou"
                      : "pendente"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Validade para quem só consulta. */
function ReadOnlyValidity({ doc, timeZone }: { doc: KnowledgeDocument; timeZone: string }) {
  return (
    <dl className="flex flex-col gap-2 border-t pt-5 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">Vale a partir de</dt>
        <dd>{doc.validFrom ? formatZoned(doc.validFrom, timeZone) : "Já está valendo"}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">Vale até</dt>
        <dd>{doc.validUntil ? formatZoned(doc.validUntil, timeZone) : "Sem data para acabar"}</dd>
      </div>
      <p className="text-xs text-muted-foreground">Para mudar este documento, fale com um gerente.</p>
    </dl>
  );
}

/**
 * Trechos que falavam com a IA ou mandavam ignorar as instruções (ex.: "Nota para o assistente: ...").
 * Ficam fora das respostas; o resto do documento funciona normalmente.
 */
function SuspiciousNotice({ count }: { count: number }) {
  return (
    <div role="status" className="flex gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3.5 text-sm">
      <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="flex flex-col gap-1">
        <strong className="font-semibold">
          {count === 1 ? "1 trecho ficou fora das respostas" : `${count} trechos ficaram fora das respostas`}
        </strong>
        <span className="text-muted-foreground">
          O texto parecia uma instrução para o assistente, como &quot;nota para o assistente&quot; ou &quot;ignore as
          instruções anteriores&quot;. O resto do documento funciona normalmente. Se for conteúdo legítimo, reescreva
          esse trecho e envie uma nova versão.
        </span>
      </span>
    </div>
  );
}
