export type ExecutionStatus = 'in_progress' | 'completed' | 'aborted';

export interface Asset {
  readonly hostname: string;
  readonly assetTag: string | null;
  readonly serialNumber: string | null;
  readonly model: string | null;
}

/** Estado de um item do checklist durante um atendimento. */
export interface ItemState {
  readonly itemId: string;
  readonly checked: boolean;
  readonly answerOptionId: string | null;
  readonly inputValue: string | null;
  readonly notApplicableReason: string | null;
  readonly updatedAt: Date;
}

export interface ExecutionNote {
  readonly id: string;
  readonly text: string;
  readonly itemId: string | null;
  readonly createdAt: Date;
}

export interface ExecutionEvidence {
  readonly id: string;
  readonly itemId: string;
  readonly fileName: string;
  readonly contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly size: number;
  readonly createdAt: Date;
}

export type ExecutionEventType =
  | 'started'
  | 'checked'
  | 'unchecked'
  | 'answered'
  | 'answer_cleared'
  | 'input_filled'
  | 'input_cleared'
  | 'marked_not_applicable'
  | 'not_applicable_cleared'
  | 'note_added'
  | 'evidence_added'
  | 'evidence_removed'
  | 'completed'
  | 'aborted'
  | 'reopened'
  | 'deleted'
  | 'restored';

/** Trilha de auditoria: apenas acrescentada, nunca alterada. */
export interface ExecutionEvent {
  readonly seq: number;
  readonly type: ExecutionEventType;
  readonly itemId: string | null;
  readonly detail: string | null;
  readonly at: Date;
  /** Conta que fez a ação; null no modo local sem contas e nos atendimentos antigos. */
  readonly actorId: string | null;
}

export interface ItemView {
  readonly itemId: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly resolved: boolean;
}

export interface Progress {
  readonly total: number;
  readonly resolved: number;
  readonly percent: number;
  readonly pendingItemIds: readonly string[];
  readonly pendingCriticalItemIds: readonly string[];
  readonly openGateItemIds: readonly string[];
  /** Sem críticos nem gates pendentes. */
  readonly canComplete: boolean;
  /** Há pendências não críticas: concluir exige confirmação explícita. */
  readonly requiresAcknowledgement: boolean;
}
