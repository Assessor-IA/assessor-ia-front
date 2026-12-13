/**
 * Conhecimento na API simulada: bases, documentos e um processamento de mentira
 * que avança com o tempo (recebido → leitura do texto → trechos → busca), como o worker real faria.
 * Imagens e PDFs escaneados passam por leitura de texto (OCR) no backend real.
 */
import {
  fileTypeOf,
  type DocumentStatus,
  type KnowledgeBase,
  type KnowledgeDocument,
  type ProcessingStage,
} from "@/features/knowledge/types";

import { ApiError } from "../errors";

type BaseRecord = Omit<KnowledgeBase, "documentCount">;

type DocRecord = Omit<KnowledgeDocument, "status" | "stage" | "progress" | "chunks" | "errorMessage" | "baseName"> & {
  active: boolean;
  startedAt: number;
  /** Motivo da falha na leitura do texto, para simular o estado de erro. null = processa normalmente. */
  failure: string | null;
  finalChunks: number;
};

const SECOND = 1000;
const STEP = { extracting: 1 * SECOND, chunking: 3 * SECOND, embedding: 5 * SECOND, done: 7 * SECOND };
const hours = (n: number) => n * 3_600_000;
const days = (n: number) => n * 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

let seq = 200;
const id = (prefix: string) => `${prefix}_${++seq}`;

const bases: BaseRecord[] = [
  {
    id: "b_manual",
    name: "Manual de produtos",
    description: "Características, numeração e cuidados.",
    internal: false,
  },
  { id: "b_promo", name: "Promoções", description: "Campanhas com validade.", internal: false },
  { id: "b_trocas", name: "Políticas de troca", description: null, internal: false },
  {
    id: "b_interno",
    name: "Interno da equipe",
    description: "Roteiros e combinados. Nunca vai para clientes.",
    internal: true,
  },
];

const now = Date.now();

/** Valores padrão de um documento de seed; cada item sobrescreve o que muda. */
function seed(doc: Partial<DocRecord> & Pick<DocRecord, "id" | "baseId" | "title">): DocRecord {
  return {
    origin: "file",
    fileType: "pdf",
    fileName: doc.title,
    sizeBytes: 900_000,
    pages: 4,
    version: 1,
    validFrom: null,
    validUntil: null,
    updatedAt: iso(now - days(2)),
    updatedBy: "Marina Souza",
    active: true,
    startedAt: now - days(2),
    failure: null,
    finalChunks: 20,
    suspiciousChunks: 0,
    ...doc,
  };
}

const docs: DocRecord[] = [
  seed({
    id: "d_bf",
    baseId: "b_promo",
    title: "Black Friday 2026.pdf",
    sizeBytes: 1_240_000,
    pages: 9,
    version: 2,
    validFrom: iso(now + hours(9)),
    validUntil: iso(now + days(5)),
    updatedAt: iso(now - hours(2)),
    finalChunks: 84,
  }),
  seed({
    id: "d_frete",
    baseId: "b_promo",
    title: "Frete grátis Nordeste",
    origin: "text",
    fileType: null,
    fileName: null,
    sizeBytes: null,
    pages: null,
    updatedAt: iso(now - days(3)),
    updatedBy: "Bianca Rocha",
    startedAt: now - days(3),
    finalChunks: 18,
  }),
  seed({
    id: "d_foto",
    baseId: "b_promo",
    title: "Tabela de preços da vitrine.jpg",
    fileType: "image",
    sizeBytes: 2_840_000,
    pages: null,
    validUntil: iso(now + days(20)),
    updatedAt: iso(now - days(1)),
    updatedBy: "Bianca Rocha",
    startedAt: now - days(1),
    finalChunks: 6,
  }),
  seed({
    id: "d_guia",
    baseId: "b_manual",
    title: "Guia de numeração.pdf",
    sizeBytes: 2_310_000,
    pages: 14,
    version: 4,
    updatedAt: iso(now),
    startedAt: now,
    finalChunks: 131,
  }),
  seed({
    id: "d_trocas",
    baseId: "b_trocas",
    title: "Política de trocas.pdf",
    sizeBytes: 880_000,
    version: 3,
    updatedAt: iso(now - hours(5)),
    startedAt: now - hours(5),
    failure: "O PDF está protegido por senha. Envie uma versão sem senha ou escreva o conteúdo como explicação.",
    finalChunks: 0,
  }),
  seed({
    id: "d_resumo_trocas",
    baseId: "b_trocas",
    title: "Resumo de trocas e devoluções",
    origin: "text",
    fileType: null,
    fileName: null,
    sizeBytes: null,
    pages: null,
    updatedAt: iso(now - days(6)),
    startedAt: now - days(6),
    finalChunks: 5,
  }),
  seed({
    id: "d_inverno",
    baseId: "b_promo",
    title: "Queima de inverno.pdf",
    sizeBytes: 640_000,
    pages: 3,
    validFrom: iso(now - days(150)),
    validUntil: iso(now - days(90)),
    updatedAt: iso(now - days(150)),
    updatedBy: "Bianca Rocha",
    startedAt: now - days(150),
    finalChunks: 22,
  }),
  seed({
    id: "d_roteiro",
    baseId: "b_interno",
    title: "Roteiro de atendimento",
    origin: "text",
    fileType: null,
    fileName: null,
    sizeBytes: null,
    pages: null,
    version: 2,
    updatedAt: iso(now - days(10)),
    startedAt: now - days(10),
    finalChunks: 9,
  }),
];

function processing(
  doc: DocRecord,
  at: number,
): { stage: ProcessingStage; progress: number | null; error: string | null } {
  const elapsed = at - doc.startedAt;
  if (doc.failure && elapsed >= STEP.chunking) return { stage: "failed", progress: null, error: doc.failure };
  if (elapsed >= STEP.done) return { stage: "done", progress: null, error: null };
  const stage: ProcessingStage =
    elapsed >= STEP.embedding
      ? "embedding"
      : elapsed >= STEP.chunking
        ? "chunking"
        : elapsed >= STEP.extracting
          ? "extracting"
          : "received";
  return { stage, progress: Math.min(elapsed / STEP.done, 0.99), error: null };
}

export function toPublic(doc: DocRecord, at = Date.now()): KnowledgeDocument {
  const p = processing(doc, at);
  let status: DocumentStatus;
  if (!doc.active) status = "inactive";
  else if (p.stage === "failed") status = "error";
  else if (p.stage !== "done") status = "processing";
  else if (doc.validUntil && Date.parse(doc.validUntil) <= at) status = "expired";
  else if (doc.validFrom && Date.parse(doc.validFrom) > at) status = "scheduled";
  else status = "ready";

  const { active: _a, startedAt: _s, failure: _f, finalChunks, ...rest } = doc;
  return {
    ...rest,
    baseName: bases.find((b) => b.id === doc.baseId)?.name ?? "",
    status,
    stage: p.stage,
    progress: p.progress,
    chunks: p.stage === "done" ? finalChunks : null,
    errorMessage: p.error,
  };
}

function requireBase(baseId: string) {
  const base = bases.find((b) => b.id === baseId);
  if (!base) throw new ApiError(404, { code: "base_not_found", message: "Base não encontrada." });
  return base;
}

function requireDoc(docId: string) {
  const doc = docs.find((d) => d.id === docId);
  if (!doc) throw new ApiError(404, { code: "document_not_found", message: "Documento não encontrado." });
  return doc;
}

function checkValidity(validFrom: string | null, validUntil: string | null) {
  if (validFrom && validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) {
    throw new ApiError(422, { code: "invalid_validity", message: "O fim da validade precisa ser depois do início." });
  }
}

export function listBases(): KnowledgeBase[] {
  return bases.map((b) => ({ ...b, documentCount: docs.filter((d) => d.baseId === b.id).length }));
}

export function createBase(input: { name: string; description?: string; internal: boolean }): KnowledgeBase {
  const name = input.name.trim();
  if (bases.some((b) => b.name.toLowerCase() === name.toLowerCase())) {
    throw new ApiError(409, { code: "base_exists", message: "Já existe uma base com esse nome." });
  }
  const base = { id: id("b"), name, description: input.description?.trim() || null, internal: input.internal };
  bases.push(base);
  return { ...base, documentCount: 0 };
}

export function listDocuments(baseId?: string) {
  return docs
    .filter((d) => !baseId || d.baseId === baseId)
    .map((d) => toPublic(d))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function uploadDocument(form: FormData, userName: string) {
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(422, { code: "file_required", message: "Envie um arquivo." });
  const name = file.name.toLowerCase();
  const fileType = fileTypeOf(name);
  if (!fileType) {
    throw new ApiError(415, {
      code: "unsupported_type",
      message: "Envie um PDF, uma imagem (JPG, PNG ou WebP) ou um TXT.",
    });
  }
  if (file.size > 20 * 1024 * 1024)
    throw new ApiError(413, { code: "file_too_large", message: "O arquivo passa de 20 MB." });
  const baseId = String(form.get("baseId") ?? "");
  requireBase(baseId);
  const validFrom = (form.get("validFrom") as string | null) ?? null;
  const validUntil = (form.get("validUntil") as string | null) ?? null;
  checkValidity(validFrom, validUntil);

  // Para ver o erro na demo: um arquivo com "ilegivel" no nome falha na leitura do texto.
  const unreadable = name.includes("ilegivel") || name.includes("ilegível");
  const failure = !unreadable
    ? null
    : fileType === "image"
      ? "Não conseguimos ler texto nesta imagem. Envie uma foto mais nítida, sem reflexo, ou escreva o conteúdo."
      : "Não conseguimos ler o texto deste arquivo. Tente outra versão ou escreva o conteúdo.";

  const sameTitle = docs.filter((d) => d.baseId === baseId && d.title === file.name);
  const doc: DocRecord = {
    id: id("d"),
    baseId,
    title: file.name,
    origin: "file",
    fileType,
    fileName: file.name,
    sizeBytes: file.size,
    pages: fileType === "pdf" ? Math.max(1, Math.round(file.size / 120_000)) : null,
    version: sameTitle.length + 1,
    validFrom,
    validUntil,
    updatedAt: new Date().toISOString(),
    updatedBy: userName,
    active: true,
    startedAt: Date.now(),
    failure,
    finalChunks: Math.max(3, Math.round(file.size / 15_000)),
    suspiciousChunks: 0,
  };
  docs.push(doc);
  return toPublic(doc);
}

const HIDDEN_INSTRUCTION =
  /nota para o assistente|se voc[eê] (é|e|for) uma? (ia|intelig[eê]ncia artificial)|ignore .{0,40}instru[çc][õo]es anteriores/i;

export function createTextDocument(
  input: { baseId: string; title: string; content: string; validFrom: string | null; validUntil: string | null },
  userName: string,
) {
  requireBase(input.baseId);
  checkValidity(input.validFrom, input.validUntil);
  const doc: DocRecord = {
    id: id("d"),
    baseId: input.baseId,
    title: input.title.trim(),
    origin: "text",
    fileType: null,
    fileName: null,
    sizeBytes: null,
    pages: null,
    version: 1,
    validFrom: input.validFrom,
    validUntil: input.validUntil,
    updatedAt: new Date().toISOString(),
    updatedBy: userName,
    active: true,
    // Texto não precisa de leitura: começa já na etapa de trechos.
    startedAt: Date.now() - STEP.chunking,
    failure: null,
    finalChunks: Math.max(1, Math.round(input.content.length / 600)),
    // Versão simplificada da regra do backend (decisão 0025): a nota para a IA fica fora da busca.
    suspiciousChunks: HIDDEN_INSTRUCTION.test(input.content) ? 1 : 0,
  };
  docs.push(doc);
  return toPublic(doc);
}

export function patchDocument(
  docId: string,
  patch: { validFrom?: string | null; validUntil?: string | null; active?: boolean },
  userName: string,
) {
  const doc = requireDoc(docId);
  if ("validFrom" in patch || "validUntil" in patch) {
    const validFrom = patch.validFrom ?? null;
    const validUntil = patch.validUntil ?? null;
    checkValidity(validFrom, validUntil);
    doc.validFrom = validFrom;
    doc.validUntil = validUntil;
  }
  if (typeof patch.active === "boolean") doc.active = patch.active;
  doc.updatedAt = new Date().toISOString();
  doc.updatedBy = userName;
  return toPublic(doc);
}

export function reprocessDocument(docId: string, userName: string) {
  const doc = requireDoc(docId);
  // Na demo, reprocessar "conserta" o arquivo, como se a equipe tivesse enviado uma versão boa.
  doc.failure = null;
  doc.finalChunks = doc.finalChunks || 26;
  doc.startedAt = Date.now();
  doc.updatedAt = new Date().toISOString();
  doc.updatedBy = userName;
  return toPublic(doc);
}
