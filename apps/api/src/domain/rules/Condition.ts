/**
 * Expressão condicional que controla a visibilidade de um item do checklist
 * com base nas respostas de itens do tipo `decision`.
 */
export type Condition =
  | { readonly op: 'answerIs'; readonly itemId: string; readonly optionId: string }
  | { readonly op: 'and'; readonly all: readonly Condition[] }
  | { readonly op: 'or'; readonly any: readonly Condition[] }
  | { readonly op: 'not'; readonly cond: Condition };

/** Retorna a opção escolhida para uma decisão, ou `undefined` se não respondida/invisível. */
export type AnswerLookup = (decisionItemId: string) => string | undefined;

export function evaluateCondition(condition: Condition, answerOf: AnswerLookup): boolean {
  switch (condition.op) {
    case 'answerIs':
      return answerOf(condition.itemId) === condition.optionId;
    case 'and':
      return condition.all.every((c) => evaluateCondition(c, answerOf));
    case 'or':
      return condition.any.some((c) => evaluateCondition(c, answerOf));
    case 'not':
      return !evaluateCondition(condition.cond, answerOf);
  }
}

/** Lista todas as referências (decisão + opção) usadas em uma condição. */
export function collectReferences(
  condition: Condition,
): Array<{ itemId: string; optionId: string }> {
  switch (condition.op) {
    case 'answerIs':
      return [{ itemId: condition.itemId, optionId: condition.optionId }];
    case 'and':
      return condition.all.flatMap(collectReferences);
    case 'or':
      return condition.any.flatMap(collectReferences);
    case 'not':
      return collectReferences(condition.cond);
  }
}

/** Descrição legível de uma condição, usada em relatórios. */
export function describeCondition(
  condition: Condition,
  labelOf: (itemId: string, optionId: string) => string,
): string {
  switch (condition.op) {
    case 'answerIs':
      return labelOf(condition.itemId, condition.optionId);
    case 'and':
      return condition.all.map((c) => describeCondition(c, labelOf)).join(' E ');
    case 'or':
      return `(${condition.any.map((c) => describeCondition(c, labelOf)).join(' OU ')})`;
    case 'not':
      return `NÃO (${describeCondition(condition.cond, labelOf)})`;
  }
}
