import { ApiError } from "@/lib/api/errors";
import { formatDateTime, formatTime } from "@/lib/format";

import { draftStampSchema, type DraftStamp } from "./types";

/**
 * Edição do mesmo rascunho por mais de uma pessoa (decisão 0026 do backend).
 *
 * A tela guarda a versão que abriu (a "base"). Quando outra pessoa grava, a comparação é de três
 * pontas: o que estava na base, o que você mudou e o que a outra pessoa mudou. Nada é juntado sem a
 * pessoa confirmar: o diálogo só deixa marcado o que não briga.
 */

export type ConflictCode = "edit_conflict" | "draft_changed";

/** O 409 de quem salvou a partir de uma revisão antiga, ou de quem publicou um rascunho que mudou. */
export function conflictOf(error: unknown, code: ConflictCode = "edit_conflict"): DraftStamp | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.code !== code) return null;
  const parsed = draftStampSchema.safeParse(error.details);
  return parsed.success ? parsed.data : { revision: 0, updatedBy: null, updatedAt: null };
}

/** "às 10:42" hoje, ou "em 11/12/2026 às 10:42" em outro dia. */
export function whenText(iso: string | null, now = Date.now()) {
  if (!iso) return "";
  const sameDay = new Date(iso).toDateString() === new Date(now).toDateString();
  return sameDay ? `às ${formatTime(iso)}` : `em ${formatDateTime(iso)}`;
}

// ---------- comparação campo a campo ----------

export type FieldSpec<F> = {
  key: keyof F & string;
  label: string;
  /** Como o valor aparece no diálogo. Texto longo vai inteiro, com as quebras de linha. */
  format: (value: F[keyof F]) => string;
};

/**
 * mine: só você mudou. theirs: só a outra pessoa mudou. both: os dois mudaram, para valores
 * diferentes, e a pessoa precisa escolher. same: os dois chegaram ao mesmo valor.
 */
export type FieldChange = "mine" | "theirs" | "both" | "same";

export type FieldDiff<F> = FieldSpec<F> & {
  change: FieldChange;
  mine: string;
  theirs: string;
  base: string;
};

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function compareFields<F>(specs: FieldSpec<F>[], base: F, mine: F, theirs: F): FieldDiff<F>[] {
  return specs.flatMap((spec) => {
    const b = base[spec.key];
    const m = mine[spec.key];
    const t = theirs[spec.key];
    const mineChanged = !equal(b, m);
    const theirsChanged = !equal(b, t);
    if (!mineChanged && !theirsChanged) return [];
    const change: FieldChange =
      mineChanged && theirsChanged ? (equal(m, t) ? "same" : "both") : mineChanged ? "mine" : "theirs";
    return [{ ...spec, change, base: spec.format(b), mine: spec.format(m), theirs: spec.format(t) }];
  });
}

/** Escolha inicial de cada campo: o que não briga já vem marcado; o que os dois mudaram fica em aberto. */
export function initialChoices<F>(diffs: FieldDiff<F>[]): Partial<Record<keyof F, "mine" | "theirs">> {
  const out: Partial<Record<keyof F, "mine" | "theirs">> = {};
  for (const d of diffs) {
    if (d.change === "mine") out[d.key] = "mine";
    else if (d.change === "theirs" || d.change === "same") out[d.key] = "theirs";
  }
  return out;
}

/** Junta as duas versões pelas escolhas. Parte sempre da versão da outra pessoa (a que está salva). */
export function mergeChoices<F>(mine: F, theirs: F, choices: Partial<Record<keyof F, "mine" | "theirs">>): F {
  const merged = { ...theirs };
  for (const key of Object.keys(choices) as (keyof F)[]) {
    if (choices[key] === "mine") merged[key] = mine[key];
  }
  return merged;
}

// ---------- cópia local do que ainda não foi salvo ----------

/**
 * O formulário guarda no navegador o que a pessoa digitou e ainda não salvou, junto com a versão de
 * onde partiu. Assim, recarregar a página ou perder a conexão não apaga o texto, e ao recuperar a
 * comparação continua certa. É texto de configuração da empresa, não dado de cliente.
 */
export type DraftBackup<F> = {
  revision: number;
  base: F;
  values: F;
  savedAt: string;
};

const BACKUP_PREFIX = "assessoria.rascunho.agentes";

export function backupKey(userId: string, target: string) {
  return `${BACKUP_PREFIX}.${userId}.${target}`;
}

export function readBackup<F>(key: string): DraftBackup<F> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftBackup<F>;
    return typeof parsed?.revision === "number" && parsed.values && parsed.base ? parsed : null;
  } catch {
    return null;
  }
}

export function writeBackup<F>(key: string, backup: DraftBackup<F>) {
  try {
    window.localStorage.setItem(key, JSON.stringify(backup));
  } catch {
    // Sem espaço ou navegação privada: a cópia é um extra, a tela segue sem ela.
  }
}

export function clearBackup(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Idem.
  }
}

export function sameValues(a: unknown, b: unknown) {
  return equal(a, b);
}
