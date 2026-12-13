import { z } from "zod";

/** Contratos do conhecimento. Alinhados com o módulo knowledge do FastAPI. */

export const knowledgeBaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  /** Base interna: só para a equipe, nunca usada em respostas a clientes. */
  internal: z.boolean(),
  documentCount: z.number(),
});

/**
 * Estado calculado pelo backend:
 * - processing: ainda extraindo, dividindo em trechos ou gerando embeddings
 * - ready: pronto e valendo agora
 * - scheduled: pronto, mas a validade ainda não começou
 * - expired: a validade já terminou
 * - error: o processamento falhou (a versão anterior, se houver, continua valendo)
 * - inactive: desativado por alguém da equipe
 */
export const documentStatusSchema = z.enum(["processing", "ready", "scheduled", "expired", "error", "inactive"]);

/** Etapa do processamento, para mostrar o progresso. */
export const processingStageSchema = z.enum(["received", "extracting", "chunking", "embedding", "done", "failed"]);

/** Tipo do arquivo enviado. Imagem e PDF escaneado passam por leitura de texto (OCR) no backend. */
export const fileTypeSchema = z.enum(["pdf", "image", "txt"]);

export const documentSchema = z.object({
  id: z.string(),
  baseId: z.string(),
  baseName: z.string(),
  title: z.string(),
  origin: z.enum(["file", "text"]),
  fileType: fileTypeSchema.nullable(),
  fileName: z.string().nullable(),
  sizeBytes: z.number().nullable(),
  pages: z.number().nullable(),
  version: z.number(),
  status: documentStatusSchema,
  stage: processingStageSchema,
  /** 0 a 1, só enquanto processa. */
  progress: z.number().nullable(),
  chunks: z.number().nullable(),
  errorMessage: z.string().nullable(),
  /** Início da validade (incluso). null = desde já. */
  validFrom: z.iso.datetime().nullable(),
  /** Fim da validade (NÃO incluso). null = sem prazo. */
  validUntil: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
  updatedBy: z.string(),
  /** Trechos que pareciam instrução para o assistente e ficaram fora das respostas (decisão 0025 do backend). */
  suspiciousChunks: z.number().int().default(0),
});

export type KnowledgeBase = z.infer<typeof knowledgeBaseSchema>;
export type DocumentStatus = z.infer<typeof documentStatusSchema>;
export type FileType = z.infer<typeof fileTypeSchema>;
export type ProcessingStage = z.infer<typeof processingStageSchema>;
export type KnowledgeDocument = z.infer<typeof documentSchema>;

// ---------- entradas ----------

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Extensões aceitas e o tipo de cada uma. O backend confere de novo pelo conteúdo do arquivo. */
export const ACCEPTED_EXTENSIONS: Record<string, FileType> = {
  pdf: "pdf",
  txt: "txt",
  jpg: "image",
  jpeg: "image",
  png: "image",
  webp: "image",
};

/** Valor do atributo accept do input de arquivo. */
export const ACCEPT_ATTRIBUTE =
  ".pdf,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/jpeg,image/png,image/webp";

export function fileTypeOf(name: string): FileType | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return ACCEPTED_EXTENSIONS[ext] ?? null;
}

/** Validade como digitada (datetime-local no fuso da empresa). Fim, se houver, depois do início. */
export const validityInputSchema = z
  .object({ validFrom: z.string(), validUntil: z.string() })
  .refine((v) => !v.validFrom || !v.validUntil || v.validUntil > v.validFrom, {
    message: "O fim precisa ser depois do início.",
    path: ["validUntil"],
  });

export const newBaseInputSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome à base.").max(60, "Use até 60 caracteres."),
  description: z.string().max(200, "Use até 200 caracteres.").optional(),
  internal: z.boolean(),
});

export const textDocumentInputSchema = z.object({
  baseId: z.string().min(1, "Escolha a base."),
  title: z.string().trim().min(3, "Dê um título.").max(120, "Use até 120 caracteres."),
  content: z.string().trim().min(20, "Escreva pelo menos algumas frases."),
});

export type ValidityInput = z.infer<typeof validityInputSchema>;
export type NewBaseInput = z.infer<typeof newBaseInputSchema>;
export type TextDocumentInput = z.infer<typeof textDocumentInputSchema>;

/** Validade já convertida para ISO em UTC, como o backend espera. */
export type ValidityPayload = { validFrom: string | null; validUntil: string | null };

/** Erro de arquivo antes de enviar, ou null se estiver ok. */
export function validateFile(file: File): string | null {
  if (!fileTypeOf(file.name)) return "Envie um PDF, uma imagem (JPG, PNG ou WebP) ou um TXT.";
  if (file.size > MAX_UPLOAD_BYTES) return "O arquivo passa de 20 MB.";
  if (file.size === 0) return "O arquivo está vazio.";
  return null;
}
