import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Primitivos                                                          */
/* ------------------------------------------------------------------ */

export const idSchema = z.string().trim().min(1).max(64);

export const ITEM_KINDS = ['task', 'decision', 'input', 'info'] as const;
export const itemKindSchema = z.enum(ITEM_KINDS);
export type ItemKind = z.infer<typeof itemKindSchema>;

export const SEVERITIES = ['normal', 'important', 'critical'] as const;
export const severitySchema = z.enum(SEVERITIES);
export type Severity = z.infer<typeof severitySchema>;

/* ------------------------------------------------------------------ */
/* Regras condicionais                                                 */
/* ------------------------------------------------------------------ */

export type Condition =
  | { op: 'answerIs'; itemId: string; optionId: string }
  | { op: 'and'; all: Condition[] }
  | { op: 'or'; any: Condition[] }
  | { op: 'not'; cond: Condition };

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ op: z.literal('answerIs'), itemId: idSchema, optionId: idSchema }),
    z.object({ op: z.literal('and'), all: z.array(conditionSchema).min(1) }),
    z.object({ op: z.literal('or'), any: z.array(conditionSchema).min(1) }),
    z.object({ op: z.literal('not'), cond: conditionSchema }),
  ]),
);

/* ------------------------------------------------------------------ */
/* Documento do perfil (entrada: criar/editar/importar)                */
/* ------------------------------------------------------------------ */

export const decisionOptionSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1).max(200),
});
export type DecisionOption = z.infer<typeof decisionOptionSchema>;

export const inputSpecSchema = z.object({
  label: z.string().trim().min(1).max(200),
  placeholder: z.string().max(200).default(''),
  /** Expressão regular opcional para validar o valor informado (ex.: chave de licença). */
  pattern: z.string().max(300).nullable().default(null),
});
export type InputSpec = z.infer<typeof inputSpecSchema>;

export const attachmentSchema = z.object({
  label: z.string().trim().min(1).max(200),
  url: z.string().trim().min(1).max(2000),
});
export type Attachment = z.infer<typeof attachmentSchema>;

export const checklistItemSchema = z.object({
  id: idSchema,
  kind: itemKindSchema,
  title: z.string().trim().min(1).max(300),
  /** Markdown simples; suporta variáveis do perfil no formato {{chave}}. */
  instructions: z.string().max(10_000).default(''),
  severity: severitySchema.default('normal'),
  /** Enquanto não resolvido, bloqueia os itens seguintes da mesma categoria. */
  isGate: z.boolean().default(false),
  options: z.array(decisionOptionSchema).default([]),
  input: inputSpecSchema.nullable().default(null),
  visibleWhen: conditionSchema.nullable().default(null),
  attachments: z.array(attachmentSchema).default([]),
});
export type ChecklistItemDto = z.infer<typeof checklistItemSchema>;

export const checklistCategorySchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(120),
  icon: z.string().max(40).nullable().default(null),
  items: z.array(checklistItemSchema).default([]),
});
export type ChecklistCategoryDto = z.infer<typeof checklistCategorySchema>;

export const VARIABLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

export const variableInputSchema = z.object({
  key: z.string().regex(VARIABLE_KEY_PATTERN, 'Use letras, números e _ (começando por letra).'),
  label: z.string().trim().min(1).max(120),
  isSecret: z.boolean().default(false),
  /**
   * Valor da variável. Para variáveis secretas, `null` significa
   * "manter o valor atual armazenado" (o cliente nunca recebe o segredo por padrão).
   */
  value: z.string().max(2000).nullable(),
});
export type VariableInput = z.infer<typeof variableInputSchema>;

export const profileDocumentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(''),
  variables: z.array(variableInputSchema).default([]),
  categories: z.array(checklistCategorySchema).default([]),
});
export type ProfileDocumentInput = z.input<typeof profileDocumentSchema>;
export type ProfileDocument = z.infer<typeof profileDocumentSchema>;

/* ------------------------------------------------------------------ */
/* Saída (respostas da API)                                            */
/* ------------------------------------------------------------------ */

export interface VariableDto {
  key: string;
  label: string;
  isSecret: boolean;
  /** Sempre `null` para segredos — use o endpoint de revelação. */
  value: string | null;
  hasValue: boolean;
}

export type ProfileStatus = 'active' | 'archived';

export interface ProfileSummaryDto {
  id: string;
  name: string;
  description: string;
  status: ProfileStatus;
  /** Última versão publicada (0 = nunca publicado). */
  version: number;
  hasUnpublishedChanges: boolean;
  categoryCount: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileDto extends ProfileSummaryDto {
  variables: VariableDto[];
  categories: ChecklistCategoryDto[];
}

export interface SecretValueDto {
  key: string;
  value: string;
}
