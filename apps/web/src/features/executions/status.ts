import type { ExecutionStatus } from '@benchcheck/contracts';

export const statusLabel: Record<ExecutionStatus, string> = {
  in_progress: 'Em andamento',
  completed: 'Concluído',
  aborted: 'Cancelado',
};

export const statusTone = {
  in_progress: 'action',
  completed: 'done',
  aborted: 'neutral',
} as const;
