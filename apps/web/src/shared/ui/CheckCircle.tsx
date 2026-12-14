import { cn } from '../lib/format';
import { Icon } from './Icon';

/** Checkbox circular com preenchimento animado (micro-interação principal). */
export function CheckCircle({
  checked,
  onChange,
  disabled,
  label,
  tone = 'action',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  tone?: 'action' | 'critical';
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative flex size-[26px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color] duration-200',
        checked
          ? 'border-done-bright bg-done-bright text-on-done'
          : tone === 'critical'
            ? 'border-critical/60 hover:border-critical'
            : 'border-ink-3/60 hover:border-action',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      {checked && (
        <Icon
          name="check"
          size={16}
          strokeWidth={2.6}
          className="animate-[pop_320ms_var(--ease-spring)]"
        />
      )}
    </button>
  );
}
