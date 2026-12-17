"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agentPath } from "@/config/routes";
import { useBases } from "@/features/knowledge/hooks";
import { errorMessage } from "@/lib/api/errors";

import { conflictOf, type FieldSpec } from "../editing";
import { useCreateSpecialist, useEditingPresence, useSaveSpecialist, useSuggest } from "../hooks";
import {
  examplesToText,
  specialistFormSchema,
  textToExamples,
  type Specialist,
  type SpecialistDraft,
  type SpecialistForm,
} from "../types";
import { useConcurrentDraft, type ServerDraft } from "../use-concurrent-draft";
import { BasesMultiSelect } from "./bases-multi-select";
import { ConflictDialog, DraftBanners, LastEdit, PresenceNotice } from "./concurrent-editing";

const empty: SpecialistForm = {
  name: "",
  intent: "",
  examples: "",
  instructions: "",
  baseIds: [],
  canHandoff: true,
  active: true,
};

const INSTRUCTIONS_PLACEHOLDER = `Ex.:
- Cumprimente pelo nome quando souber e vá direto ao ponto.
- Responda só com o que está nos documentos; cite o valor e as condições.
- Se faltar alguma informação para responder, pergunte antes de supor.
- Se o cliente quiser negociar ou reclamar, passe para a equipe.`;

function toForm(agent: Specialist): SpecialistForm {
  return {
    name: agent.name,
    intent: agent.intent,
    examples: examplesToText(agent.examples),
    instructions: agent.instructions,
    baseIds: agent.baseIds,
    canHandoff: agent.canHandoff,
    active: agent.active,
  };
}

function toDraft(form: SpecialistForm): SpecialistDraft {
  return { ...form, name: form.name.trim(), examples: textToExamples(form.examples) };
}

function toServer(agent: Specialist): ServerDraft<SpecialistForm> {
  return { revision: agent.revision, updatedAt: agent.updatedAt, updatedBy: agent.updatedBy, values: toForm(agent) };
}

/** Um assistente novo ainda não tem com quem brigar: a cópia local é o que importa. */
const NEW_DRAFT: ServerDraft<SpecialistForm> = { revision: 0, updatedAt: null, updatedBy: null, values: empty };

const yesNo = (value: unknown) => (value ? "Sim" : "Não");

/** Os campos na ordem da tela, com os nomes que a pessoa vê. */
function useSpecialistFields(): FieldSpec<SpecialistForm>[] {
  const { data: bases = [] } = useBases();
  return useMemo(() => {
    const names = new Map(bases.map((b) => [b.id, b.name]));
    return [
      { key: "name", label: "Nome", format: String },
      { key: "active", label: "Atendendo", format: yesNo },
      {
        key: "baseIds",
        label: "O que ele pode consultar",
        format: (ids) => (ids as string[]).map((id) => names.get(id) ?? "Base excluída").join("\n"),
      },
      { key: "intent", label: "Assuntos", format: String },
      { key: "examples", label: "Perguntas de exemplo", format: String },
      { key: "instructions", label: "Como ele deve agir com o cliente", format: String },
      { key: "canHandoff", label: "Pode passar para a equipe", format: yesNo },
    ];
  }, [bases]);
}

/**
 * Tela de edição de um assistente. Sem `agent`, cria um novo e depois abre a tela dele.
 * `locked`: o assistente vai sair na próxima publicação; o formulário fica só para leitura.
 */
export function SpecialistEditor({ agent, locked = false }: { agent?: Specialist; locked?: boolean }) {
  const router = useRouter();
  const create = useCreateSpecialist();
  const save = useSaveSpecialist(agent?.id ?? "");
  const suggest = useSuggest();
  const mutation = agent ? save : create;

  const server = useMemo(() => (agent ? toServer(agent) : NEW_DRAFT), [agent]);
  const form = useForm<SpecialistForm>({ resolver: zodResolver(specialistFormSchema), defaultValues: server.values });
  const { errors, isDirty } = form.formState;
  const fields = useSpecialistFields();
  const editing = useEditingPresence(agent?.id ?? null);
  const draft = useConcurrentDraft({
    form,
    server,
    fields,
    target: agent?.id ?? "novo",
    saveError: save.error,
    resetSave: save.reset,
  });
  // O 409 já abre a comparação; a mensagem em vermelho fica para os outros erros.
  const error = conflictOf(mutation.error) ? null : mutation.error;

  const onSubmit = form.handleSubmit((values) => {
    if (agent) {
      save.mutate(
        { draft: toDraft(values), revision: draft.revision },
        { onSuccess: (saved) => draft.saved(toServer(saved)) },
      );
      return;
    }
    create.mutate(toDraft(values), {
      onSuccess: (created) => {
        // Com `cacheComponents`, o Next guarda esta tela escondida com o estado; ao voltar em
        // "Novo assistente", ela precisa estar limpa, sem o assistente que acabou de ser criado.
        draft.discard();
        suggest.reset();
        create.reset();
        router.replace(agentPath(created.id));
      },
    });
  });

  const baseIds = useWatch({ control: form.control, name: "baseIds" });
  const examplesCount = textToExamples(useWatch({ control: form.control, name: "examples" })).length;

  function suggestFromBases() {
    suggest.mutate(
      { name: form.getValues("name"), baseIds },
      {
        onSuccess: (s) => {
          form.setValue("intent", s.intent, { shouldDirty: true, shouldValidate: true });
          form.setValue("examples", examplesToText(s.examples), { shouldDirty: true });
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <PresenceNotice people={editing} what="este assistente" />
      <DraftBanners draft={draft} what="este assistente" />
      <ConflictDialog draft={draft} what="este assistente" />
      <form onSubmit={onSubmit} noValidate className="flex flex-col rounded-xl border bg-card">
        <fieldset disabled={locked} className="contents">
          {/* Em tela larga, duas colunas: à esquerda o que ele atende e consulta; à direita, como age. */}
          <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-2 lg:gap-10">
            <div className="flex min-w-0 flex-col gap-8">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="agent-name">Nome</Label>
                  <Input
                    id="agent-name"
                    placeholder="Ex.: Pagamentos"
                    aria-invalid={!!errors.name}
                    {...form.register("name")}
                  />
                  {errors.name && <p className="text-xs text-danger">{errors.name.message}</p>}
                </div>
                <Controller
                  control={form.control}
                  name="active"
                  render={({ field }) => (
                    <Label className="min-h-11 cursor-pointer font-normal">
                      <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                      Atendendo
                    </Label>
                  )}
                />
              </div>

              <Section
                id="agent-bases"
                title="O que ele pode consultar"
                description="As bases de conhecimento com os documentos que ele usa para responder. A recepção também olha esses documentos para saber quando chamar este assistente."
              >
                <Controller
                  control={form.control}
                  name="baseIds"
                  render={({ field }) => (
                    <BasesMultiSelect labelledBy="agent-bases" value={field.value} onChange={field.onChange} />
                  )}
                />
                {!baseIds.length && (
                  <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
                    <CircleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
                    Sem bases, ele não tem o que consultar e vai passar as perguntas para a equipe.
                  </p>
                )}
              </Section>

              <Section
                title="Sobre o que ele atende"
                description="O que a recepção lê para decidir chamar este assistente. Escreva os assuntos concretos, não só um título. Os documentos das bases também contam, então não precisa listar tudo."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={suggestFromBases}
                    disabled={!baseIds.length}
                    loading={suggest.isPending}
                  >
                    <Sparkles aria-hidden="true" />
                    {suggest.isPending ? "Sugerindo…" : "Sugerir com IA"}
                  </Button>
                }
              >
                {!baseIds.length && (
                  <p className="text-xs text-muted-foreground">
                    Escolha as bases acima para a IA sugerir pelos documentos.
                  </p>
                )}
                {suggest.isError && (
                  <p role="alert" className="text-sm text-danger">
                    {errorMessage(suggest.error)}
                  </p>
                )}
                {suggest.isSuccess && (
                  <p className="text-xs text-info">Sugestão preenchida pelos documentos. Revise antes de salvar.</p>
                )}
                <div className="flex flex-col gap-2">
                  <Label htmlFor="agent-intent">Assuntos</Label>
                  <Textarea
                    id="agent-intent"
                    rows={3}
                    placeholder="Ex.: formas de pagamento, parcelamento, boletos, segunda via e reembolso."
                    aria-invalid={!!errors.intent}
                    {...form.register("intent")}
                  />
                  {errors.intent && <p className="text-xs text-danger">{errors.intent.message}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="agent-examples">Perguntas de exemplo (opcional)</Label>
                  <Textarea
                    id="agent-examples"
                    rows={5}
                    placeholder={"Ex.:\nParcela em quantas vezes?\nComo pego a segunda via do boleto?"}
                    {...form.register("examples")}
                  />
                  <p className="text-xs text-muted-foreground">
                    Uma por linha ({examplesCount} de até 20). Ajudam a recepção a acertar, mas o cliente não precisa
                    perguntar igual.
                  </p>
                </div>
              </Section>
            </div>

            <div className="flex min-w-0 flex-col gap-8 lg:border-l lg:pl-10">
              <Section
                title="Como ele deve agir com o cliente"
                description="O passo a passo do atendimento deste assistente: como cumprimentar, o que perguntar, o que responder e quando passar para a equipe. As regras de conduta valem por cima disto."
              >
                <Label htmlFor="agent-instructions" className="sr-only">
                  Como ele deve agir com o cliente
                </Label>
                <Textarea
                  id="agent-instructions"
                  rows={8}
                  className="lg:min-h-80"
                  placeholder={INSTRUCTIONS_PLACEHOLDER}
                  aria-invalid={!!errors.instructions}
                  {...form.register("instructions")}
                />
                {errors.instructions && <p className="text-xs text-danger">{errors.instructions.message}</p>}
              </Section>

              <Controller
                control={form.control}
                name="canHandoff"
                render={({ field }) => (
                  <Label className="cursor-pointer items-start font-normal leading-relaxed">
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(v) => field.onChange(v === true)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-semibold">Pode passar para a equipe.</span> Quando não souber responder,
                      segue as regras de &quot;Precisa de uma pessoa&quot;, na Recepção.
                    </span>
                  </Label>
                )}
              />

              {error && (
                <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
                  {errorMessage(error)}
                </p>
              )}
            </div>
          </div>

          <footer className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 rounded-b-xl border-t bg-card px-5 py-4 sm:px-6">
            <span className="mr-auto">
              {isDirty ? (
                <span className="text-sm text-warning">Alterações não salvas</span>
              ) : (
                agent && <LastEdit updatedBy={agent.updatedBy} updatedAt={agent.updatedAt} />
              )}
            </span>
            {agent && (
              <Button type="button" variant="ghost" disabled={!isDirty} onClick={draft.discard}>
                Descartar
              </Button>
            )}
            <Button type="submit" disabled={agent && !isDirty} loading={mutation.isPending}>
              {mutation.isPending ? "Salvando…" : agent ? "Salvar" : "Criar assistente"}
            </Button>
          </footer>
        </fieldset>
      </form>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  action,
  children,
}: {
  id?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
