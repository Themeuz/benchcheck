import { useState } from 'react';
import { cn } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Group } from '../../../shared/ui/Group';
import { Icon } from '../../../shared/ui/Icon';
import type { DraftVariable } from '../draft';

const inputClass =
  'h-9 w-full min-w-0 rounded-control border border-transparent bg-fill px-2.5 text-[14px] outline-none transition-colors focus:border-action focus:bg-surface';

const toKey = (label: string) =>
  label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .map((w, i) =>
      i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
    )
    .join('')
    .replace(/^[^a-zA-Z]+/, '')
    .slice(0, 40);

/**
 * Variáveis do perfil (domínio, IPs, senhas...). Segredos são cifrados no servidor,
 * mascarados aqui e nunca exportados.
 */
export function VariablesEditor({
  variables,
  onChange,
  onReveal,
}: {
  variables: DraftVariable[];
  onChange: (variables: DraftVariable[]) => void;
  onReveal: (key: string) => Promise<string>;
}) {
  const [visible, setVisible] = useState<Record<string, boolean>>({});

  const update = (index: number, patch: Partial<DraftVariable>) =>
    onChange(variables.map((v, i) => (i === index ? { ...v, ...patch } : v)));

  return (
    <Group
      header="Variáveis"
      aside={
        <Button
          variant="plain"
          size="sm"
          icon="plus"
          onClick={() =>
            onChange([
              ...variables,
              { key: '', label: '', isSecret: false, value: '', hasValue: false },
            ])
          }
        >
          Adicionar variável
        </Button>
      }
      footer="Use {{chave}} no título ou nas instruções dos itens. Valores secretos são cifrados no banco, ficam ocultos na tela e não entram na exportação."
    >
      {variables.length === 0 ? (
        <p className="px-4 py-4 text-[14px] text-ink-2">
          Nenhuma variável. Cadastre aqui o domínio, o IP da impressora ou a senha do admin local
          para reutilizar nas instruções.
        </p>
      ) : (
        <div className="divide-y divide-hairline">
          <div className="hidden grid-cols-[1.2fr_1fr_1.4fr_104px] gap-2 px-4 pt-3 pb-1 text-[12px] font-medium text-ink-3 sm:grid">
            <span>Nome</span>
            <span>Chave</span>
            <span>Valor</span>
            <span />
          </div>
          {variables.map((v, index) => {
            const keepsSecret = v.isSecret && v.value === null;
            return (
              <div
                key={index}
                className="grid grid-cols-2 gap-2 px-4 py-2.5 sm:grid-cols-[1.2fr_1fr_1.4fr_104px] sm:items-center"
              >
                <input
                  aria-label="Nome da variável"
                  placeholder="Domínio AD"
                  className={inputClass}
                  value={v.label}
                  onChange={(e) => {
                    const label = e.target.value;
                    const autoKey = !v.key || v.key === toKey(v.label);
                    update(index, { label, ...(autoKey ? { key: toKey(label) } : {}) });
                  }}
                />
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-[13px] text-ink-3">
                    {'{{'}
                  </span>
                  <input
                    aria-label="Chave"
                    placeholder="domain"
                    className={cn(inputClass, 'px-6 font-mono text-[13px]')}
                    value={v.key}
                    onChange={(e) =>
                      update(index, { key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })
                    }
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[13px] text-ink-3">
                    {'}}'}
                  </span>
                </div>
                <input
                  aria-label="Valor"
                  type={v.isSecret && !visible[index] ? 'password' : 'text'}
                  placeholder={
                    keepsSecret && v.hasValue
                      ? '•••••• guardado'
                      : v.isSecret
                        ? 'Senha ou chave'
                        : 'empresa.local'
                  }
                  className={cn(inputClass, 'col-span-2 sm:col-span-1')}
                  value={v.value ?? ''}
                  onChange={(e) => update(index, { value: e.target.value })}
                  autoComplete="off"
                />
                <div className="col-span-2 flex justify-end gap-0.5 sm:col-span-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={v.isSecret ? 'lock' : 'key'}
                    className={v.isSecret ? 'text-action' : undefined}
                    aria-label={
                      v.isSecret
                        ? 'Secreta (clique para tornar comum)'
                        : 'Comum (clique para tornar secreta)'
                    }
                    title={v.isSecret ? 'Secreta' : 'Tornar secreta'}
                    aria-pressed={v.isSecret}
                    onClick={() => update(index, { isSecret: !v.isSecret, value: v.value ?? '' })}
                  />
                  {v.isSecret && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={visible[index] ? 'eyeOff' : 'eye'}
                      aria-label={visible[index] ? 'Ocultar valor' : 'Mostrar valor'}
                      onClick={async () => {
                        if (!visible[index] && keepsSecret && v.hasValue)
                          update(index, { value: await onReveal(v.key) });
                        setVisible((s) => ({ ...s, [index]: !s[index] }));
                      }}
                    />
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    aria-label="Remover variável"
                    onClick={() => onChange(variables.filter((_, i) => i !== index))}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {variables.some((v) => v.isSecret) && (
        <div className="flex items-center gap-2 border-t border-hairline bg-fill/50 px-4 py-2.5 text-[13px] text-ink-2">
          <Icon name="lock" size={14} /> Segredos em branco mantêm o valor já guardado.
        </div>
      )}
    </Group>
  );
}
