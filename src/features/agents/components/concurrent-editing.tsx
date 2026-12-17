"use client";

import { GitCompareArrows, History, Info, TriangleAlert, Users, X } from "lucide-react";
import { useState } from "react";
import type { FieldValues } from "react-hook-form";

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
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

import { initialChoices, whenText, type FieldDiff } from "../editing";
import type { AgentsPresence } from "../types";
import type { Choices, ConcurrentDraft } from "../use-concurrent-draft";

/** "Bianca Rocha", "Bianca Rocha e Ítalo", "Bianca Rocha, Ítalo e mais 1". */
export function namesText(people: { userName: string }[]) {
  const names = [...new Set(people.map((p) => p.userName))];
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
}

/** Aviso de quem mais está com este rascunho aberto. Não trava nada: só evita a surpresa. */
export function PresenceNotice({ people, what }: { people: AgentsPresence[]; what: string }) {
  if (!people.length) return null;
  const several = new Set(people.map((p) => p.userId)).size > 1;
  return (
    <p
      role="status"
      className="flex animate-reveal items-start gap-2.5 rounded-lg border border-info/30 bg-info-soft px-4 py-3 text-sm leading-relaxed text-info"
    >
      <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong className="font-semibold">
          {namesText(people)} {several ? "estão editando" : "está editando"} {what} agora.
        </strong>{" "}
        Vocês podem editar juntos. Se alguém salvar antes de você, a tela mostra as duas versões para você escolher o
        que fica.
      </span>
    </p>
  );
}

/** "Alterado por Bianca Rocha às 10:42". Some quando não há autor conhecido. */
export function LastEdit({ updatedBy, updatedAt }: { updatedBy: string | null; updatedAt: string | null }) {
  if (!updatedBy || !updatedAt) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Alterado por {updatedBy} {whenText(updatedAt)}
    </p>
  );
}

/**
 * As faixas da edição simultânea, em ordem de urgência: cópia local para recuperar, o rascunho mudou
 * enquanto você editava, e o aviso do que acabou de acontecer.
 */
export function DraftBanners<F extends FieldValues>({ draft, what }: { draft: ConcurrentDraft<F>; what: string }) {
  return (
    <div className="flex flex-col gap-3 empty:hidden" aria-live="polite">
      {draft.offer && (
        <div className="flex animate-reveal flex-wrap items-center gap-3 rounded-lg border border-info/30 bg-info-soft px-4 py-3 text-sm text-info">
          <History aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Você tem mudanças não salvas {whenText(draft.offer.savedAt)}, guardadas neste navegador.
          </span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={draft.dismissOffer}>
              Descartar
            </Button>
            <Button type="button" size="sm" onClick={draft.recover}>
              Recuperar
            </Button>
          </div>
        </div>
      )}
      {draft.stale && !draft.offer && (
        <div
          role="alert"
          className="flex animate-reveal flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning"
        >
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">
              {draft.who} alterou {what} {draft.when}.
            </strong>{" "}
            Você tem mudanças que ainda não foram salvas. Compare as duas versões antes de salvar.
          </span>
          <Button type="button" size="sm" variant="outline" onClick={draft.compare}>
            <GitCompareArrows aria-hidden="true" />
            Comparar as versões
          </Button>
        </div>
      )}
      {draft.notice && !draft.stale && (
        <div className="flex animate-reveal items-center gap-3 rounded-lg border bg-muted/50 px-4 py-2.5 text-sm text-muted-foreground">
          <Info aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{draft.notice}</span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Fechar aviso"
            onClick={draft.dismissNotice}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

const changeBadge: Record<FieldDiff<unknown>["change"], { label: string; variant: "warning" | "info" | "neutral" }> = {
  both: { label: "Os dois mudaram", variant: "warning" },
  mine: { label: "Só você mudou", variant: "info" },
  theirs: { label: "Só a outra pessoa mudou", variant: "info" },
  same: { label: "Os dois mudaram igual", variant: "neutral" },
};

/**
 * Comparação campo a campo depois que outra pessoa salvou o mesmo rascunho. O que não briga já vem
 * marcado; o que os dois mudaram fica em aberto até a pessoa escolher. Nada é salvo aqui: a escolha
 * vai para o formulário, e a pessoa confere e salva.
 */
export function ConflictDialog<F extends FieldValues>({ draft, what }: { draft: ConcurrentDraft<F>; what: string }) {
  return (
    <Dialog open={draft.comparing} onOpenChange={(open) => !open && draft.cancelCompare()}>
      {draft.comparing && <ConflictBody draft={draft} what={what} />}
    </Dialog>
  );
}

function ConflictBody<F extends FieldValues>({ draft, what }: { draft: ConcurrentDraft<F>; what: string }) {
  const diffs = draft.diffs;
  const [choices, setChoices] = useState<Choices<F>>(() => initialChoices(diffs));
  const open = diffs.filter((d) => d.change === "both" && !choices[d.key]);
  const theirsName = draft.who;

  return (
    <DialogContent className="max-w-4xl">
      <DialogHeader>
        <DialogTitle>
          {theirsName} salvou {what} {draft.when}
        </DialogTitle>
        <DialogDescription>
          Suas mudanças não foram perdidas. Escolha o que fica em cada campo; o resultado vai para o formulário e só é
          gravado quando você clicar em Salvar.
        </DialogDescription>
      </DialogHeader>

      {diffs.length === 0 ? (
        <p className="rounded-lg bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          As duas versões ficaram iguais. Você pode continuar de onde está.
        </p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label="Campos que mudaram">
          {diffs.map((diff) => (
            <li key={diff.key}>
              <FieldChoice
                diff={diff}
                theirsName={theirsName}
                value={choices[diff.key]}
                onChange={(value) => setChoices((c) => ({ ...c, [diff.key]: value }))}
              />
            </li>
          ))}
        </ul>
      )}

      {open.length > 0 && (
        <p className="text-sm text-warning" aria-live="polite">
          Falta escolher {open.length === 1 ? "1 campo" : `${open.length} campos`} que os dois mudaram.
        </p>
      )}

      <DialogFooter className="gap-2 sm:justify-between">
        <Button type="button" variant="ghost" onClick={draft.keepTheirs}>
          Descartar as minhas mudanças
        </Button>
        <Button type="button" disabled={open.length > 0} onClick={() => draft.apply(choices)}>
          Levar para o formulário
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function FieldChoice<F>({
  diff,
  theirsName,
  value,
  onChange,
}: {
  diff: FieldDiff<F>;
  theirsName: string;
  value: "mine" | "theirs" | undefined;
  onChange: (value: "mine" | "theirs") => void;
}) {
  const badge = changeBadge[diff.change];
  const id = `conflict-${diff.key}`;
  // Os dois chegaram ao mesmo valor: não há o que escolher.
  if (diff.change === "same") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border p-4">
        <FieldHeader label={diff.label} badge={badge} />
        <Value text={diff.theirs} />
      </div>
    );
  }
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
      <legend className="sr-only">{diff.label}</legend>
      <FieldHeader label={diff.label} badge={badge} />
      <RadioGroup
        value={value ?? ""}
        onValueChange={(v) => onChange(v as "mine" | "theirs")}
        className="grid gap-3 md:grid-cols-2"
        aria-label={`O que fica em ${diff.label}`}
      >
        <Option id={`${id}-mine`} value="mine" checked={value === "mine"} title="A minha versão" text={diff.mine} />
        <Option
          id={`${id}-theirs`}
          value="theirs"
          checked={value === "theirs"}
          title={`A versão de ${theirsName}`}
          text={diff.theirs}
        />
      </RadioGroup>
    </fieldset>
  );
}

function FieldHeader({ label, badge }: { label: string; badge: (typeof changeBadge)[keyof typeof changeBadge] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-semibold">{label}</span>
      <Badge variant={badge.variant}>{badge.label}</Badge>
    </div>
  );
}

function Option({
  id,
  value,
  checked,
  title,
  text,
}: {
  id: string;
  value: "mine" | "theirs";
  checked: boolean;
  title: string;
  text: string;
}) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-stretch gap-2 rounded-lg border p-3 font-normal transition-colors",
        checked ? "border-primary bg-primary/5" : "hover:bg-muted/50",
      )}
    >
      <span className="flex items-center gap-2 text-sm font-medium">
        <RadioGroupItem id={id} value={value} />
        {title}
      </span>
      <Value text={text} />
    </Label>
  );
}

function Value({ text }: { text: string }) {
  return (
    <span className="max-h-48 overflow-y-auto rounded-md bg-muted/50 px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
      {text || <span className="text-muted-foreground italic">(vazio)</span>}
    </span>
  );
}
