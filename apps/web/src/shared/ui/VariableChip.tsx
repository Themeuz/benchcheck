import type { VariableDto } from '@benchcheck/contracts';
import { useState } from 'react';
import { cn } from '../lib/format';
import { Icon } from './Icon';
import { useToast } from './Toast';

/**
 * Exibe o valor de uma variável dentro das instruções.
 * Segredos aparecem mascarados; revelar/copiar busca o valor sob demanda.
 */
export function VariableChip({
  variable,
  variableKey,
  reveal,
}: {
  variable: VariableDto | undefined;
  variableKey: string;
  reveal: (key: string) => Promise<string>;
}) {
  const toast = useToast();
  const [revealed, setRevealed] = useState<string | null>(null);

  if (!variable) {
    return (
      <span className="rounded-[5px] bg-critical-soft px-1 text-critical">{`{{${variableKey}}}`}</span>
    );
  }

  const copy = async () => {
    const value = variable.isSecret
      ? (revealed ?? (await reveal(variable.key)))
      : (variable.value ?? '');
    await navigator.clipboard.writeText(value);
    toast.show(`${variable.label} copiado`);
  };

  if (!variable.isSecret) {
    return (
      <button
        type="button"
        onClick={copy}
        title={`${variable.label} — clique para copiar`}
        className="rounded-[6px] bg-action-soft px-1.5 py-px font-medium text-action transition-colors hover:bg-action/15"
      >
        {variable.value}
      </button>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-[6px] bg-fill px-1.5 py-px align-baseline"
      title={variable.label}
    >
      <Icon name="key" size={13} className="text-ink-3" />
      <span className={cn('font-medium text-ink', !revealed && 'tracking-[0.12em]')}>
        {revealed ?? '••••••'}
      </span>
      <button
        type="button"
        aria-label={revealed ? `Ocultar ${variable.label}` : `Revelar ${variable.label}`}
        onClick={async () => setRevealed(revealed ? null : await reveal(variable.key))}
        className="ml-0.5 rounded p-0.5 text-ink-3 hover:text-ink"
      >
        <Icon name={revealed ? 'eyeOff' : 'eye'} size={14} />
      </button>
      <button
        type="button"
        aria-label={`Copiar ${variable.label}`}
        onClick={copy}
        className="rounded p-0.5 text-ink-3 hover:text-ink"
      >
        <Icon name="copy" size={14} />
      </button>
    </span>
  );
}
