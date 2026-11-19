import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../lib/format';

const control =
  'w-full rounded-control bg-fill px-3.5 text-[15px] text-ink placeholder:text-ink-3 outline-none ' +
  'border border-transparent transition-[border-color,background-color,box-shadow] duration-150 ' +
  'focus:bg-surface focus:border-action focus:shadow-[0_0_0_4px_rgb(0_113_227/0.14)]';

interface FieldShellProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  id: string;
  children: ReactNode;
  className?: string;
}

function FieldShell({ label, hint, error, id, children, className }: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-[13px] text-critical" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="footnote">{hint}</p>
      ) : null}
    </div>
  );
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  containerClassName?: string;
};

export function TextField({
  label,
  hint,
  error,
  className,
  containerClassName,
  id,
  ...rest
}: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId} className={containerClassName}>
      <input
        id={fieldId}
        className={cn(control, 'h-10', error && 'border-critical', className)}
        {...rest}
      />
    </FieldShell>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  containerClassName?: string;
};

export function TextArea({
  label,
  hint,
  error,
  className,
  containerClassName,
  id,
  ...rest
}: TextAreaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId} className={containerClassName}>
      <textarea
        id={fieldId}
        className={cn(control, 'min-h-24 resize-y py-2.5 leading-[1.45]', className)}
        {...rest}
      />
    </FieldShell>
  );
}

/** Interruptor estilo iOS. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="flex flex-col">
        <span className="text-[15px]">{label}</span>
        {description && <span className="footnote">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-done-bright' : 'bg-fill-strong',
        )}
      >
        <span
          className={cn(
            'absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_1px_1px_rgb(0_0_0/0.16)]',
            'transition-transform duration-300 ease-[var(--ease-spring)]',
            checked && 'translate-x-5',
          )}
        />
      </button>
    </div>
  );
}

/** Controle segmentado (HIG). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  disabled,
}: {
  value: T | null;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex max-w-full flex-wrap rounded-[9px] bg-fill p-[2px]',
        disabled && 'opacity-50',
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-[7px] font-medium transition-[background-color,box-shadow,color] duration-200',
              size === 'sm' ? 'h-7 px-3 text-[13px]' : 'h-8 px-4 text-[14px]',
              active
                ? 'bg-surface text-ink shadow-[0_1px_3px_rgb(0_0_0/0.1),0_1px_1px_rgb(0_0_0/0.04)]'
                : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
