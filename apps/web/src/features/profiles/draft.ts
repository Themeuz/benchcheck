import type {
  ChecklistCategoryDto,
  ChecklistItemDto,
  Condition,
  ItemKind,
  ProfileDocumentInput,
  ProfileDto,
} from '@benchcheck/contracts';
import { newId } from '../../shared/lib/format';

/** Variável em edição: `value === null` em segredo = manter o valor guardado no servidor. */
export interface DraftVariable {
  key: string;
  label: string;
  isSecret: boolean;
  value: string | null;
  hasValue: boolean;
}

export interface Draft {
  name: string;
  description: string;
  variables: DraftVariable[];
  categories: ChecklistCategoryDto[];
}

export const emptyDraft = (): Draft => ({
  name: '',
  description: '',
  variables: [],
  categories: [],
});

export const toDraft = (p: ProfileDto): Draft => ({
  name: p.name,
  description: p.description,
  variables: p.variables.map((v) => ({ ...v })),
  categories: structuredClone(p.categories),
});

export const toPayload = (d: Draft): ProfileDocumentInput => ({
  name: d.name,
  description: d.description,
  // Segredo deixado em branco = manter o valor já guardado no servidor.
  variables: d.variables.map(({ key, label, isSecret, value, hasValue }) => ({
    key,
    label,
    isSecret,
    value: isSecret && hasValue && !value ? null : (value ?? (isSecret ? null : '')),
  })),
  categories: d.categories,
});

export const newItem = (kind: ItemKind = 'task'): ChecklistItemDto => ({
  id: newId(),
  kind,
  title: '',
  instructions: '',
  severity: 'normal',
  isGate: false,
  options:
    kind === 'decision'
      ? [
          { id: newId(), label: 'Sim' },
          { id: newId(), label: 'Não' },
        ]
      : [],
  input: kind === 'input' ? { label: 'Valor', placeholder: '', pattern: null } : null,
  visibleWhen: null,
  attachments: [],
});

export const newCategory = (title: string): ChecklistCategoryDto => ({
  id: newId(),
  title,
  icon: null,
  items: [],
});

export const CATEGORY_SUGGESTIONS = [
  'Sistema Operacional',
  'Contas e Permissões',
  'Rede e VPN',
  'Softwares',
  'Periféricos',
  'Entrega',
];

export const KIND_LABEL: Record<ItemKind, string> = {
  task: 'Tarefa',
  decision: 'Decisão',
  input: 'Registro de valor',
  info: 'Informação',
};

export function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved!);
  return next;
}

/* ----------------------------- condições ----------------------------- */

export interface SimpleRule {
  itemId: string;
  optionId: string;
}

export interface SimpleCondition {
  mode: 'all' | 'any';
  rules: SimpleRule[];
}

/** Converte a condição para o formato editável na UI, ou `null` se for avançada (not/aninhada). */
export function toSimple(condition: Condition | null): SimpleCondition | null | 'advanced' {
  if (!condition) return null;
  if (condition.op === 'answerIs')
    return { mode: 'all', rules: [{ itemId: condition.itemId, optionId: condition.optionId }] };
  const list =
    condition.op === 'and' ? condition.all : condition.op === 'or' ? condition.any : null;
  if (list && list.every((c) => c.op === 'answerIs')) {
    return {
      mode: condition.op === 'and' ? 'all' : 'any',
      rules: list.map((c) =>
        c.op === 'answerIs'
          ? { itemId: c.itemId, optionId: c.optionId }
          : { itemId: '', optionId: '' },
      ),
    };
  }
  return 'advanced';
}

export function fromSimple(simple: SimpleCondition | null): Condition | null {
  if (!simple) return null;
  const rules = simple.rules.filter((r) => r.itemId && r.optionId);
  if (rules.length === 0) return null;
  const leaves: Condition[] = rules.map((r) => ({
    op: 'answerIs',
    itemId: r.itemId,
    optionId: r.optionId,
  }));
  if (leaves.length === 1) return leaves[0]!;
  return simple.mode === 'all' ? { op: 'and', all: leaves } : { op: 'or', any: leaves };
}

/** Descrição legível: "Licença = Não e Caminho = Home". */
export function describeCondition(
  condition: Condition | null,
  decisions: Map<string, ChecklistItemDto>,
): string | null {
  if (!condition) return null;
  const walk = (c: Condition): string => {
    switch (c.op) {
      case 'answerIs': {
        const d = decisions.get(c.itemId);
        const option = d?.options.find((o) => o.id === c.optionId)?.label ?? '?';
        return `${d?.title || 'decisão removida'} = ${option}`;
      }
      case 'and':
        return c.all.map(walk).join(' e ');
      case 'or':
        return c.any.map(walk).join(' ou ');
      case 'not':
        return `não (${walk(c.cond)})`;
    }
  };
  return walk(condition);
}

/** Decisões que aparecem antes do item (únicas referências válidas em condições). */
export function decisionsBefore(
  categories: ChecklistCategoryDto[],
  itemId: string | null,
): ChecklistItemDto[] {
  const out: ChecklistItemDto[] = [];
  for (const c of categories) {
    for (const i of c.items) {
      if (i.id === itemId) return out;
      if (i.kind === 'decision') out.push(i);
    }
  }
  return out;
}
