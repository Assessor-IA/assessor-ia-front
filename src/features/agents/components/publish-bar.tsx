"use client";

import { CircleCheck, CloudUpload, History, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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
import { routes } from "@/config/routes";
import { errorMessage } from "@/lib/api/errors";
import { formatRelative } from "@/lib/format";

import { publishStateBadge, publishStateLabels } from "../constants";
import { useDiscardChanges, usePublish } from "../hooks";
import { useAgentsUi } from "../store";
import { useSeenDraft } from "../use-concurrent-draft";
import type { AgentsConfig } from "../types";

/** Estado da publicação. Recepção e assistentes vão ao ar juntos, numa versão do conjunto (o número fica só por trás). */
export function PublishBar({ config }: { config: AgentsConfig }) {
  const open = useAgentsUi((s) => s.publishOpen);
  const setOpen = useAgentsUi((s) => s.setPublishOpen);
  const publish = usePublish();
  const discard = useDiscardChanges();
  const [discardOpen, setDiscardOpen] = useState(false);
  const live = config.publishedVersion > 0;
  // O que a pessoa revisou na confirmação. Se alguém mudar o rascunho nesse meio tempo, a API recusa.
  const seenToPublish = useSeenDraft(open, config.draftRevision, publish.error);
  const seenToDiscard = useSeenDraft(discardOpen, config.draftRevision, discard.error);

  const pending = [
    ...(config.router.state !== "published" ? [{ name: "Recepção", state: config.router.state }] : []),
    ...config.specialists.filter((s) => s.state !== "published").map((s) => ({ name: s.name, state: s.state })),
  ];

  return (
    <>
      <div
        role="status"
        className={
          pending.length
            ? "flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning"
            : "flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground"
        }
      >
        {pending.length ? (
          <span className="flex-1">
            <strong className="font-semibold">
              {pending.length} {pending.length === 1 ? "bloco em edição" : "blocos em edição"}.
            </strong>{" "}
            Os clientes continuam sendo atendidos como antes até você colocar as mudanças no ar.
          </span>
        ) : (
          <span className="flex flex-1 items-center gap-2">
            <CircleCheck aria-hidden="true" className="size-4 text-success" />
            Tudo no ar
            {config.publishedAt && ` (atualizado ${formatRelative(config.publishedAt)} por ${config.publishedBy})`}.
          </span>
        )}
        {live && (
          <Button asChild variant="ghost" size="sm">
            <Link href={routes.agentVersions}>
              <History aria-hidden="true" />
              Histórico
            </Link>
          </Button>
        )}
        {live && pending.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setDiscardOpen(true)}>
            <Undo2 aria-hidden="true" />
            Descartar mudanças
          </Button>
        )}
        <Button onClick={() => setOpen(true)} disabled={!pending.length}>
          <CloudUpload aria-hidden="true" />
          Colocar no ar
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) publish.reset();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Colocar as mudanças no ar?</DialogTitle>
            <DialogDescription>
              Os clientes passam a ser atendidos com estas mudanças assim que você confirmar.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col divide-y rounded-lg border">
            {pending.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                {p.name}
                <Badge variant={publishStateBadge[p.state]}>{publishStateLabels[p.state]}</Badge>
              </li>
            ))}
          </ul>
          {publish.error && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              {errorMessage(publish.error)}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              loading={publish.isPending}
              onClick={() =>
                publish.mutate(seenToPublish, {
                  onSuccess: () => setOpen(false),
                })
              }
            >
              {publish.isPending ? "Colocando no ar…" : "Colocar no ar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={discardOpen}
        onOpenChange={(next) => {
          setDiscardOpen(next);
          if (!next) discard.reset();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Descartar as mudanças?</DialogTitle>
            <DialogDescription>
              Tudo volta a ser igual ao que está no ar. Assistentes criados e ainda não publicados são apagados. Isso
              não dá para desfazer.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col divide-y rounded-lg border">
            {pending.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                {p.name}
                <Badge variant={publishStateBadge[p.state]}>{publishStateLabels[p.state]}</Badge>
              </li>
            ))}
          </ul>
          {discard.error && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              {errorMessage(discard.error)}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDiscardOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              loading={discard.isPending}
              onClick={() => discard.mutate(seenToDiscard, { onSuccess: () => setDiscardOpen(false) })}
            >
              {discard.isPending ? "Descartando…" : "Descartar mudanças"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
