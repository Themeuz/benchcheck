import { collectReferences } from '../rules/Condition';
import { findVariableReferences } from '../rules/Template';
import type { ValidationIssue } from '../shared/DomainError';
import type { ChecklistItem, ProfileContent } from './types';

const VARIABLE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

/**
 * Valida as invariantes de um documento de perfil.
 * Regras-chave:
 *  - ids únicos (categorias, itens, opções);
 *  - `decision` exige ≥ 2 opções; `input` exige especificação;
 *  - condições só podem referenciar decisões ANTERIORES (garante ausência de ciclos);
 *  - variáveis usadas em templates precisam existir no perfil.
 */
export function validateProfileContent(content: ProfileContent): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (path: string, message: string) => issues.push({ path, message });

  if (!content.name.trim()) push('name', 'O nome do perfil é obrigatório.');

  const variableKeys = new Set<string>();
  content.variables.forEach((v, i) => {
    const path = `variables[${i}]`;
    if (!VARIABLE_KEY.test(v.key)) push(`${path}.key`, `Chave de variável inválida: "${v.key}".`);
    if (variableKeys.has(v.key)) push(`${path}.key`, `Variável duplicada: "${v.key}".`);
    if (!v.label.trim()) push(`${path}.label`, `A variável "${v.key}" precisa de um rótulo.`);
    variableKeys.add(v.key);
  });

  const categoryIds = new Set<string>();
  const seenItems = new Map<string, ChecklistItem>();

  content.categories.forEach((category, ci) => {
    const cPath = `categories[${ci}]`;
    if (categoryIds.has(category.id)) push(`${cPath}.id`, `Categoria duplicada: "${category.id}".`);
    categoryIds.add(category.id);
    if (!category.title.trim()) push(`${cPath}.title`, 'Toda categoria precisa de um título.');

    category.items.forEach((item, ii) => {
      const path = `${cPath}.items[${ii}]`;
      const label = item.title.trim() || item.id;

      if (seenItems.has(item.id)) push(`${path}.id`, `Item duplicado: "${item.id}".`);
      if (!item.title.trim()) push(`${path}.title`, 'Todo item precisa de um título.');

      if (item.kind === 'decision') {
        if (item.options.length < 2)
          push(`${path}.options`, `A decisão "${label}" precisa de ao menos 2 opções.`);
        const optionIds = new Set<string>();
        item.options.forEach((o, oi) => {
          if (optionIds.has(o.id)) push(`${path}.options[${oi}]`, `Opção duplicada em "${label}".`);
          if (!o.label.trim()) push(`${path}.options[${oi}]`, `Opção sem texto em "${label}".`);
          optionIds.add(o.id);
        });
      }

      if (item.kind === 'input') {
        if (!item.input)
          push(`${path}.input`, `O item de entrada "${label}" precisa de um rótulo de campo.`);
        else if (item.input.pattern) {
          try {
            new RegExp(item.input.pattern);
          } catch {
            push(`${path}.input.pattern`, `Expressão regular inválida em "${label}".`);
          }
        }
      }

      if (item.visibleWhen) {
        for (const ref of collectReferences(item.visibleWhen)) {
          const target = seenItems.get(ref.itemId);
          if (ref.itemId === item.id) {
            push(`${path}.visibleWhen`, `"${label}" não pode depender de si mesmo.`);
          } else if (!target) {
            push(
              `${path}.visibleWhen`,
              `"${label}" depende de uma decisão inexistente ou posterior a ele.`,
            );
          } else if (target.kind !== 'decision') {
            push(
              `${path}.visibleWhen`,
              `"${label}" depende de "${target.title}", que não é uma decisão.`,
            );
          } else if (!target.options.some((o) => o.id === ref.optionId)) {
            push(
              `${path}.visibleWhen`,
              `"${label}" referencia uma opção inexistente de "${target.title}".`,
            );
          }
        }
      }

      const templates = [item.title, item.instructions];
      for (const key of templates.flatMap(findVariableReferences)) {
        if (!variableKeys.has(key))
          push(`${path}.instructions`, `Variável {{${key}}} não definida no perfil ("${label}").`);
      }

      seenItems.set(item.id, item);
    });
  });

  return issues;
}
