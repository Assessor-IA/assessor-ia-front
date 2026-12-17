import { beforeEach, describe, expect, it } from "@jest/globals";

import {
  backupKey,
  clearBackup,
  compareFields,
  conflictOf,
  initialChoices,
  mergeChoices,
  readBackup,
  whenText,
  writeBackup,
  type FieldSpec,
} from "@/features/agents/editing";
import { ApiError } from "@/lib/api/errors";

type Form = { name: string; intent: string; examples: string; active: boolean };

const FIELDS: FieldSpec<Form>[] = [
  { key: "name", label: "Nome", format: String },
  { key: "intent", label: "Assuntos", format: String },
  { key: "examples", label: "Perguntas de exemplo", format: String },
  { key: "active", label: "Atendendo", format: (v) => (v ? "Sim" : "Não") },
];

const base: Form = { name: "Vendas", intent: "Preços.", examples: "Tem 38?", active: true };

describe("comparação de três pontas", () => {
  it("separa o que só um mudou, o que os dois mudaram e o que ficou igual", () => {
    const mine = { ...base, intent: "Preços e cores.", examples: "Tem 39?", active: false };
    const theirs = { ...base, name: "Vendas online", intent: "Preços e tamanhos.", active: false };
    const diffs = compareFields(FIELDS, base, mine, theirs);
    expect(diffs.map((d) => [d.key, d.change])).toEqual([
      ["name", "theirs"],
      ["intent", "both"],
      ["examples", "mine"],
      ["active", "same"],
    ]);
    expect(diffs.find((d) => d.key === "active")).toMatchObject({ mine: "Não", theirs: "Não", base: "Sim" });

    // O que não briga já vem marcado; o que os dois mudaram fica em aberto.
    const choices = initialChoices(diffs);
    expect(choices).toEqual({ name: "theirs", examples: "mine", active: "theirs" });
    expect(mergeChoices(mine, theirs, { ...choices, intent: "mine" })).toEqual({
      name: "Vendas online",
      intent: "Preços e cores.",
      examples: "Tem 39?",
      active: false,
    });
  });

  it("não lista nada quando ninguém mudou", () => {
    expect(compareFields(FIELDS, base, { ...base }, { ...base })).toEqual([]);
  });
});

describe("409 da edição simultânea", () => {
  it("reconhece o conflito e lê quem salvou", () => {
    const stamp = { revision: 4, updatedBy: "Bianca Rocha", updatedAt: "2026-12-13T12:42:00+00:00" };
    expect(conflictOf(new ApiError(409, { code: "edit_conflict", details: stamp }))).toEqual(stamp);
    expect(conflictOf(new ApiError(409, { code: "draft_changed", details: stamp }), "draft_changed")).toEqual(stamp);
    // Detalhe fora do formato: ainda é conflito, sem autor.
    expect(conflictOf(new ApiError(409, { code: "edit_conflict", details: "x" }))).toEqual({
      revision: 0,
      updatedBy: null,
      updatedAt: null,
    });
    expect(conflictOf(new ApiError(409, { code: "agent_exists" }))).toBeNull();
    expect(conflictOf(new ApiError(422, { code: "edit_conflict" }))).toBeNull();
    expect(conflictOf(new Error("x"))).toBeNull();
  });

  it("escreve a hora de hoje ou a data de outro dia", () => {
    const now = Date.parse("2026-12-13T15:00:00Z");
    expect(whenText("2026-12-13T13:42:00Z", now)).toBe("às 10:42");
    expect(whenText("2026-12-10T13:42:00Z", now)).toBe("em 10/12/2026 às 10:42");
    expect(whenText(null)).toBe("");
  });
});

describe("cópia local do que não foi salvo", () => {
  beforeEach(() => window.localStorage.clear());

  it("guarda, lê e apaga por pessoa e rascunho", () => {
    const key = backupKey("u_marina", "a_vendas");
    expect(key).not.toBe(backupKey("u_bianca", "a_vendas"));
    expect(readBackup(key)).toBeNull();
    const backup = { revision: 2, base, values: { ...base, intent: "Outro" }, savedAt: "2026-12-13T12:00:00Z" };
    writeBackup(key, backup);
    expect(readBackup(key)).toEqual(backup);
    clearBackup(key);
    expect(readBackup(key)).toBeNull();
  });

  it("ignora cópia estragada", () => {
    window.localStorage.setItem("k", "{não é json");
    expect(readBackup("k")).toBeNull();
    window.localStorage.setItem("k", JSON.stringify({ revision: "2" }));
    expect(readBackup("k")).toBeNull();
  });
});
