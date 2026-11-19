import { evaluateCondition } from '../rules/Condition';
import { isActionable, type ChecklistItem, type ProfileContent } from '../profile/types';
import type { ItemState, ItemView, Progress } from './types';

export interface Evaluation {
  readonly views: ReadonlyMap<string, ItemView>;
  readonly progress: Progress;
}

/**
 * Calcula, a partir do snapshot do perfil e dos estados dos itens:
 *  - visibilidade (regras condicionais em ordem: uma decisão só "vale" se estiver visível);
 *  - bloqueio por gate (itens após um gate pendente na mesma categoria);
 *  - progresso e pendências.
 */
export function evaluateChecklist(
  content: ProfileContent,
  states: ReadonlyMap<string, ItemState>,
): Evaluation {
  const answers = new Map<string, string>();
  const views = new Map<string, ItemView>();

  let total = 0;
  let resolvedCount = 0;
  const pending: string[] = [];
  const pendingCritical: string[] = [];
  const openGates: string[] = [];

  for (const category of content.categories) {
    let gateOpen = false;

    for (const item of category.items) {
      const state = states.get(item.id);
      const visible = item.visibleWhen
        ? evaluateCondition(item.visibleWhen, (id) => answers.get(id))
        : true;
      const resolved = visible && isResolved(item, state);
      const locked = visible && gateOpen;

      views.set(item.id, { itemId: item.id, visible, locked, resolved });

      if (!visible) continue;

      if (item.kind === 'decision' && state?.answerOptionId && !state.notApplicableReason) {
        answers.set(item.id, state.answerOptionId);
      }

      if (isActionable(item)) {
        total += 1;
        if (resolved) {
          resolvedCount += 1;
        } else {
          pending.push(item.id);
          if (item.severity === 'critical') pendingCritical.push(item.id);
          if (item.isGate) openGates.push(item.id);
        }
      }

      if (item.isGate && !resolved) gateOpen = true;
    }
  }

  const percent = total === 0 ? 100 : Math.round((resolvedCount / total) * 100);
  const canComplete = pendingCritical.length === 0 && openGates.length === 0;

  return {
    views,
    progress: {
      total,
      resolved: resolvedCount,
      percent,
      pendingItemIds: pending,
      pendingCriticalItemIds: pendingCritical,
      openGateItemIds: openGates,
      canComplete,
      requiresAcknowledgement: pending.length > 0,
    },
  };
}

export function isResolved(item: ChecklistItem, state: ItemState | undefined): boolean {
  if (item.kind === 'info') return true;
  if (!state) return false;
  if (state.notApplicableReason) return true;
  switch (item.kind) {
    case 'task':
      return state.checked;
    case 'decision':
      return !!state.answerOptionId && item.options.some((o) => o.id === state.answerOptionId);
    case 'input':
      return !!state.inputValue?.trim();
  }
}
