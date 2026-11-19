import type { Condition } from '../rules/Condition';

export type ItemKind = 'task' | 'decision' | 'input' | 'info';
export type Severity = 'normal' | 'important' | 'critical';

export interface DecisionOption {
  readonly id: string;
  readonly label: string;
}

export interface InputSpec {
  readonly label: string;
  readonly placeholder: string;
  readonly pattern: string | null;
}

export interface Attachment {
  readonly label: string;
  readonly url: string;
}

/**
 * Um passo do checklist.
 * - `task`: marcar/desmarcar.
 * - `decision`: pergunta com opções; respostas controlam a visibilidade de itens seguintes.
 * - `input`: registra um valor (serial, chave de licença, IP...).
 * - `info`: orientação apenas de leitura (não conta no progresso).
 */
export interface ChecklistItem {
  readonly id: string;
  readonly kind: ItemKind;
  readonly title: string;
  readonly instructions: string;
  readonly severity: Severity;
  readonly isGate: boolean;
  readonly options: readonly DecisionOption[];
  readonly input: InputSpec | null;
  readonly visibleWhen: Condition | null;
  readonly attachments: readonly Attachment[];
}

export interface ChecklistCategory {
  readonly id: string;
  readonly title: string;
  readonly icon: string | null;
  readonly items: readonly ChecklistItem[];
}

export interface ProfileVariable {
  readonly key: string;
  readonly label: string;
  /** Valor em texto puro dentro do domínio; a cifragem é responsabilidade da infraestrutura. */
  readonly value: string;
  readonly isSecret: boolean;
}

/** Conteúdo editável de um perfil (o "documento"). */
export interface ProfileContent {
  readonly name: string;
  readonly description: string;
  readonly variables: readonly ProfileVariable[];
  readonly categories: readonly ChecklistCategory[];
}

/** Cópia imutável de uma versão publicada do perfil. */
export interface ProfileSnapshot extends ProfileContent {
  readonly profileId: string;
  readonly version: number;
}

export const isActionable = (item: ChecklistItem): boolean => item.kind !== 'info';
