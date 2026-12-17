"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DefaultValues, FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form";

import { useSession } from "@/features/auth/hooks";

import {
  backupKey,
  clearBackup,
  compareFields,
  conflictOf,
  mergeChoices,
  readBackup,
  sameValues,
  whenText,
  writeBackup,
  type DraftBackup,
  type FieldSpec,
} from "./editing";

/** O rascunho como está salvo: valores do formulário, revisão e quem gravou por último. */
export type ServerDraft<F> = {
  revision: number;
  updatedAt: string | null;
  updatedBy: string | null;
  values: F;
};

export type Choices<F> = Partial<Record<keyof F, "mine" | "theirs">>;

const BACKUP_DELAY_MS = 600;

/**
 * Liga um formulário de rascunho à edição simultânea (decisão 0026 do backend):
 *
 * - guarda a versão de onde o formulário partiu (`base`) e manda a revisão dela ao salvar;
 * - se outra pessoa salvou e o formulário não tem mudança, segue a versão nova e avisa;
 * - se tem mudança, avisa antes de salvar e abre a comparação campo a campo, sem juntar nada sozinho;
 * - guarda no navegador o que ainda não foi salvo, para recuperar depois de recarregar a página.
 */
export function useConcurrentDraft<F extends FieldValues>({
  form,
  server,
  fields,
  target,
  saveError,
  resetSave,
}: {
  form: UseFormReturn<F>;
  server: ServerDraft<F>;
  fields: FieldSpec<F>[];
  /** "router" ou o id do assistente: separa as cópias locais. */
  target: string;
  saveError: unknown;
  resetSave: () => void;
}) {
  const { data: user } = useSession();
  const key = user ? backupKey(user.id, target) : null;

  const [base, setBase] = useState<ServerDraft<F>>(server);
  const [asked, setAsked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [offer, setOffer] = useState<DraftBackup<F> | null>(null);
  const [followed, setFollowed] = useState<ServerDraft<F> | null>(null);
  const { isDirty } = form.formState;
  const stale = server.revision !== base.revision;
  const who = server.updatedBy ?? "Outra pessoa";
  const when = whenText(server.updatedAt);
  // A comparação abre quando a pessoa pede ou quando o salvamento voltou com 409 e a versão nova chegou.
  const comparing = asked || (!!conflictOf(saveError) && stale);

  // Outra pessoa salvou e o formulário está sem mudanças: segue a versão nova, sem perguntar.
  if (stale && !isDirty && !comparing && !offer) {
    setBase(server);
    setFollowed(server);
    setNotice(`Atualizado com o que ${who} salvou ${when}.`);
  }
  useEffect(() => {
    if (followed) form.reset(followed.values as DefaultValues<F>);
  }, [followed, form]);

  // Cópia guardada de uma visita anterior: oferece recuperar, se for diferente do que está salvo. O
  // navegador só é lido depois de montar (no servidor não há cópia nenhuma).
  const offered = useRef(false);
  useEffect(() => {
    if (!key || offered.current) return;
    offered.current = true;
    const saved = readBackup<F>(key);
    if (!saved) return;
    if (sameValues(saved.values, server.values)) {
      clearBackup(key);
      return;
    }
    const timer = setTimeout(() => setOffer(saved));
    return () => clearTimeout(timer);
  }, [key, server.values]);

  // Guarda o que ainda não foi salvo, um instante depois de cada mudança.
  useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = form.watch(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const values = form.getValues();
        if (sameValues(values, base.values)) clearBackup(key);
        else
          writeBackup(key, { revision: base.revision, base: base.values, values, savedAt: new Date().toISOString() });
      }, BACKUP_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [form, key, base]);

  const diffs = useMemo(
    () => (comparing ? compareFields(fields, base.values, form.getValues(), server.values) : []),
    // A comparação é tirada quando o diálogo abre; o que a pessoa escolhe nele não muda os lados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comparing, server.revision],
  );

  function startFrom(next: ServerDraft<F>) {
    form.reset(next.values as DefaultValues<F>);
    setBase(next);
  }

  return {
    /** A revisão que vai junto ao salvar. */
    revision: base.revision,
    stale,
    who,
    when,
    notice,
    dismissNotice: () => setNotice(null),
    comparing,
    compare: () => setAsked(true),
    cancelCompare: () => {
      setAsked(false);
      resetSave();
    },
    diffs,

    /** Põe no formulário a junção escolhida, sem salvar: a pessoa confere e clica em Salvar. */
    apply(choices: Choices<F>) {
      const mine = form.getValues();
      const merged = mergeChoices(mine, server.values, choices);
      startFrom(server);
      for (const name of Object.keys(merged) as Path<F>[]) {
        const value = merged[name as keyof F] as PathValue<F, Path<F>>;
        if (!sameValues(value, server.values[name as keyof F])) form.setValue(name, value, { shouldDirty: true });
      }
      setAsked(false);
      resetSave();
      setNotice(
        sameValues(merged, server.values)
          ? `O formulário agora mostra o que ${who} salvou.`
          : "As duas versões foram juntadas no formulário. Confira e clique em Salvar.",
      );
    },

    /** Fica com a versão da outra pessoa e descarta o que estava na tela. */
    keepTheirs() {
      startFrom(server);
      if (key) clearBackup(key);
      setAsked(false);
      resetSave();
      setNotice(`O formulário agora mostra o que ${who} salvou.`);
    },

    /** Depois de salvar: a versão salva vira a nova base e a cópia local some. */
    saved(next: ServerDraft<F>) {
      startFrom(next);
      if (key) clearBackup(key);
      setNotice(null);
    },

    /** Descarta as mudanças da tela e volta para a base. */
    discard() {
      form.reset(base.values as DefaultValues<F>);
      if (key) clearBackup(key);
    },

    /** Cópia local de uma visita anterior, com a hora em que foi guardada. */
    offer: offer ? { savedAt: offer.savedAt } : null,
    recover() {
      if (!offer) return;
      // A comparação parte de onde a cópia partiu: se alguém salvou depois, a tela avisa e compara.
      form.reset(offer.base as DefaultValues<F>);
      form.reset(offer.values as DefaultValues<F>, { keepDefaultValues: true });
      setBase({ revision: offer.revision, updatedAt: null, updatedBy: null, values: offer.base });
      setOffer(null);
    },
    dismissOffer() {
      if (key) clearBackup(key);
      setOffer(null);
    },
  };
}

export type ConcurrentDraft<F extends FieldValues> = ReturnType<typeof useConcurrentDraft<F>>;

/**
 * A marca do rascunho que a pessoa está vendo numa confirmação (publicar, descartar, restaurar):
 * tirada quando a confirmação abre. Se a API recusar porque o rascunho mudou (409 draft_changed),
 * passa a valer a marca nova assim que a lista atualizada chega, e a pessoa confirma de novo.
 */
export function useSeenDraft(open: boolean, current: string, error: unknown) {
  const [snap, setSnap] = useState({ open, seen: current });
  if (snap.open !== open) setSnap({ open, seen: current });
  else if (open && snap.seen !== current && conflictOf(error, "draft_changed")) setSnap({ open, seen: current });
  return snap.seen;
}
