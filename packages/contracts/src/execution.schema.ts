import { z } from 'zod';
import { idSchema } from './profile.schema';
import type { ChecklistCategoryDto, VariableDto } from './profile.schema';

export const EVIDENCE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Abaixo dos 4,5 MB que o Vercel aceita por requisição; o navegador reduz a foto antes de enviar. */
export const MAX_EVIDENCE_FILE_SIZE = 4 * 1024 * 1024;
export const MAX_EVIDENCE_FILE_SIZE_LABEL = '4 MB';

/* ------------------------------------------------------------------ */
/* Entrada                                                             */
/* ------------------------------------------------------------------ */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const assetSchema = z.strictObject({
  hostname: z.string().trim().min(1, 'Informe o hostname.').max(64),
  assetTag: optionalText(64),
  serialNumber: optionalText(64),
  model: optionalText(120),
});
export type AssetInput = z.input<typeof assetSchema>;

export const startExecutionSchema = z.strictObject({
  profileId: idSchema,
  asset: assetSchema,
});
export type StartExecutionInput = z.input<typeof startExecutionSchema>;

/** Duplicar: a máquina é nova; perfil e respostas vêm do atendimento de origem. */
export const duplicateExecutionSchema = z.strictObject({ asset: assetSchema });
export type DuplicateExecutionInput = z.input<typeof duplicateExecutionSchema>;

/** Enviar o relatório em PDF: os endereços são conferidos de novo no servidor (domínio). */
export const MAX_REPORT_RECIPIENTS = 5;
export const emailReportSchema = z.strictObject({
  to: z
    .array(z.string().max(254))
    .min(1, 'Informe ao menos um e-mail.')
    .max(MAX_REPORT_RECIPIENTS, `Envie para no máximo ${MAX_REPORT_RECIPIENTS} e-mails por vez.`),
  message: z.string().max(1000, 'A mensagem passa de 1000 caracteres.').optional(),
});
export type EmailReportInput = z.input<typeof emailReportSchema>;

export interface EmailReportResultDto {
  sentTo: string[];
}

export const updateExecutionItemSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('check'), checked: z.boolean() }),
  z.strictObject({ action: z.literal('answer'), optionId: idSchema.nullable() }),
  z.strictObject({ action: z.literal('input'), value: z.string().max(2000).nullable() }),
  z.strictObject({
    action: z.literal('notApplicable'),
    reason: z.string().trim().max(500).nullable(),
  }),
]);
export type UpdateExecutionItemInput = z.infer<typeof updateExecutionItemSchema>;

export const addNoteSchema = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  itemId: idSchema.nullable().default(null),
});
export type AddNoteInput = z.input<typeof addNoteSchema>;

export const completeExecutionSchema = z.strictObject({
  /** Necessário quando há itens não críticos pendentes. */
  acknowledgePending: z.boolean().default(false),
  closingNote: z.string().trim().max(4000).default(''),
});
export type CompleteExecutionInput = z.input<typeof completeExecutionSchema>;

export const abortExecutionSchema = z.strictObject({
  reason: z.string().trim().min(1).max(1000),
});
export type AbortExecutionInput = z.input<typeof abortExecutionSchema>;

export const reopenExecutionSchema = z.strictObject({
  reason: z.string().trim().min(1, 'Informe o motivo da reabertura.').max(1000),
});
export type ReopenExecutionInput = z.input<typeof reopenExecutionSchema>;

export const listExecutionsQuerySchema = z.strictObject({
  profileId: idSchema.optional(),
  status: z.enum(['in_progress', 'completed', 'aborted']).optional(),
  search: z.string().trim().max(100).optional(),
  /** "true" lista a lixeira (só Técnico Pleno e Administrador). */
  deleted: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListExecutionsQuery = z.input<typeof listExecutionsQuerySchema>;

/* ------------------------------------------------------------------ */
/* Saída                                                               */
/* ------------------------------------------------------------------ */

export type ExecutionStatus = 'in_progress' | 'completed' | 'aborted';

export interface AssetDto {
  hostname: string;
  assetTag: string | null;
  serialNumber: string | null;
  model: string | null;
}

export interface ExecutionItemViewDto {
  itemId: string;
  visible: boolean;
  /** Bloqueado por um "gate" anterior não resolvido na mesma categoria. */
  locked: boolean;
  /** Concluído ou marcado como N/A. */
  resolved: boolean;
  checked: boolean;
  answerOptionId: string | null;
  inputValue: string | null;
  notApplicableReason: string | null;
  updatedAt: string | null;
  evidence: ExecutionEvidenceDto[];
}

export interface ExecutionEvidenceDto {
  id: string;
  fileName: string;
  contentType: (typeof EVIDENCE_MIME_TYPES)[number];
  size: number;
  createdAt: string;
}

export interface ProgressDto {
  total: number;
  resolved: number;
  percent: number;
  pendingItemIds: string[];
  pendingCriticalItemIds: string[];
  openGateItemIds: string[];
  canComplete: boolean;
  requiresAcknowledgement: boolean;
}

export interface ExecutionNoteDto {
  id: string;
  text: string;
  itemId: string | null;
  createdAt: string;
}

export interface ExecutionEventDto {
  id: string;
  type: string;
  itemId: string | null;
  at: string;
  detail: string | null;
}

export interface ExecutionSummaryDto {
  id: string;
  profileId: string;
  profileName: string;
  profileVersion: number;
  asset: AssetDto;
  technician: string;
  status: ExecutionStatus;
  percent: number;
  startedAt: string;
  finishedAt: string | null;
  /** Preenchido quando o atendimento está na lixeira. */
  deletedAt: string | null;
}

export interface ExecutionDto extends ExecutionSummaryDto {
  completedWithPending: boolean;
  closingNote: string;
  abortReason: string | null;
  snapshot: {
    name: string;
    description: string;
    variables: VariableDto[];
    categories: ChecklistCategoryDto[];
  };
  items: Record<string, ExecutionItemViewDto>;
  progress: ProgressDto;
  notes: ExecutionNoteDto[];
  events: ExecutionEventDto[];
}
