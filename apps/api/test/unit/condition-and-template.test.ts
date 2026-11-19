import { describe, expect, it } from 'vitest';
import {
  collectReferences,
  evaluateCondition,
  findVariableReferences,
  renderTemplate,
  type Condition,
} from '../../src/domain';

describe('evaluateCondition', () => {
  const answers: Record<string, string> = { license: 'no', path: 'home' };
  const lookup = (id: string) => answers[id];

  it('avalia answerIs', () => {
    expect(evaluateCondition({ op: 'answerIs', itemId: 'license', optionId: 'no' }, lookup)).toBe(
      true,
    );
    expect(evaluateCondition({ op: 'answerIs', itemId: 'license', optionId: 'yes' }, lookup)).toBe(
      false,
    );
    expect(evaluateCondition({ op: 'answerIs', itemId: 'unknown', optionId: 'x' }, lookup)).toBe(
      false,
    );
  });

  it('avalia and/or/not aninhados', () => {
    const cond: Condition = {
      op: 'and',
      all: [
        { op: 'answerIs', itemId: 'license', optionId: 'no' },
        {
          op: 'or',
          any: [
            { op: 'answerIs', itemId: 'path', optionId: 'escalate' },
            { op: 'not', cond: { op: 'answerIs', itemId: 'path', optionId: 'escalate' } },
          ],
        },
      ],
    };
    expect(evaluateCondition(cond, lookup)).toBe(true);
    expect(collectReferences(cond)).toHaveLength(3);
  });
});

describe('templates', () => {
  it('encontra e renderiza variáveis, mascarando segredos', () => {
    const tpl = 'Domínio {{domain}} / senha {{ pass }} / {{unknown}}';
    expect(findVariableReferences(tpl)).toEqual(['domain', 'pass', 'unknown']);
    const out = renderTemplate(tpl, [
      { key: 'domain', value: 'empresa.local', isSecret: false },
      { key: 'pass', value: 'segredo', isSecret: true },
    ]);
    expect(out).toBe('Domínio empresa.local / senha •••••• / {{unknown}}');
  });
});
