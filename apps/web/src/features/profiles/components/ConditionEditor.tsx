import type { ChecklistItemDto, Condition } from '@benchcheck/contracts';
import { Button } from '../../../shared/ui/Button';
import { Segmented } from '../../../shared/ui/Field';
import { fromSimple, toSimple, type SimpleCondition } from '../draft';

const selectClass =
  'h-9 min-w-0 flex-1 rounded-control border border-transparent bg-fill px-2.5 text-[14px] outline-none focus:border-action focus:bg-surface';

/**
 * Editor visual de visibilidade condicional:
 * "Mostrar somente quando [decisão] = [opção]" (combinando várias com "todas"/"qualquer").
 */
export function ConditionEditor({
  value,
  decisions,
  onChange,
}: {
  value: Condition | null;
  decisions: ChecklistItemDto[];
  onChange: (value: Condition | null) => void;
}) {
  const simple = toSimple(value);

  if (simple === 'advanced') {
    return (
      <div className="rounded-control bg-fill px-4 py-3 text-[14px]">
        <p className="text-ink-2">Este item usa uma condição avançada (importada via YAML).</p>
        <Button variant="plain" size="sm" className="-ml-3 mt-1" onClick={() => onChange(null)}>
          Substituir por regra simples
        </Button>
      </div>
    );
  }

  if (decisions.length === 0) {
    return (
      <p className="footnote rounded-control bg-fill px-4 py-3">
        Para mostrar este item só em certos casos, adicione antes dele um item do tipo Decisão (ex.:
        “Há licença Pro na BIOS?”).
      </p>
    );
  }

  const enabled = simple !== null;
  const state: SimpleCondition = simple ?? { mode: 'all', rules: [] };
  const update = (next: SimpleCondition) => onChange(fromSimple(next));

  const firstRule = () => ({
    itemId: decisions[0]!.id,
    optionId: decisions[0]!.options[0]?.id ?? '',
  });

  return (
    <div className="space-y-3">
      <Segmented<'always' | 'when'>
        ariaLabel="Visibilidade"
        size="sm"
        value={enabled ? 'when' : 'always'}
        onChange={(v) =>
          onChange(v === 'always' ? null : fromSimple({ mode: 'all', rules: [firstRule()] }))
        }
        options={[
          { value: 'always', label: 'Sempre aparece' },
          { value: 'when', label: 'Só aparece quando…' },
        ]}
      />

      {enabled && (
        <div className="space-y-2 rounded-control bg-fill/60 p-3">
          {state.rules.length > 1 && (
            <div className="flex items-center gap-2 text-[13px] text-ink-2">
              Atender
              <Segmented<'all' | 'any'>
                ariaLabel="Combinação das regras"
                size="sm"
                value={state.mode}
                onChange={(mode) => update({ ...state, mode })}
                options={[
                  { value: 'all', label: 'todas' },
                  { value: 'any', label: 'qualquer uma' },
                ]}
              />
            </div>
          )}

          {state.rules.map((rule, index) => {
            const decision = decisions.find((d) => d.id === rule.itemId);
            const setRule = (patch: Partial<typeof rule>) =>
              update({
                ...state,
                rules: state.rules.map((r, i) => (i === index ? { ...r, ...patch } : r)),
              });
            return (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Decisão"
                  className={selectClass}
                  value={rule.itemId}
                  onChange={(e) => {
                    const d = decisions.find((x) => x.id === e.target.value);
                    setRule({ itemId: e.target.value, optionId: d?.options[0]?.id ?? '' });
                  }}
                >
                  {!decision && <option value={rule.itemId}>Decisão removida</option>}
                  {decisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title || 'Decisão sem título'}
                    </option>
                  ))}
                </select>
                <span className="text-[13px] text-ink-2">for</span>
                <select
                  aria-label="Resposta"
                  className={`${selectClass} max-w-[40%]`}
                  value={rule.optionId}
                  onChange={(e) => setRule({ optionId: e.target.value })}
                >
                  {decision?.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {state.rules.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="x"
                    aria-label="Remover regra"
                    onClick={() =>
                      update({ ...state, rules: state.rules.filter((_, i) => i !== index) })
                    }
                  />
                )}
              </div>
            );
          })}

          <Button
            variant="plain"
            size="sm"
            icon="plus"
            className="-ml-2"
            onClick={() => update({ ...state, rules: [...state.rules, firstRule()] })}
          >
            Adicionar regra
          </Button>
        </div>
      )}
    </div>
  );
}
