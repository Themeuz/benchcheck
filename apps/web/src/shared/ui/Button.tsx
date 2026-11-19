import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '../lib/format';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'plain' | 'destructive' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary:
    'bg-action text-white hover:bg-action-hover active:brightness-95 disabled:bg-fill-strong disabled:text-ink-3',
  secondary: 'bg-fill text-ink hover:bg-fill-strong disabled:text-ink-3',
  plain: 'text-action hover:bg-action-soft disabled:text-ink-3',
  destructive: 'text-critical hover:bg-critical-soft disabled:text-ink-3',
  ghost: 'text-ink-2 hover:bg-fill hover:text-ink disabled:text-ink-3',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-9 px-4 text-[14px] gap-1.5',
  lg: 'h-11 px-5 text-[15px] gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  loading?: boolean;
  children?: ReactNode;
}

export function buttonStyles(variant: Variant, size: Size, iconOnly = false, className?: string) {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap',
    'transition-[background-color,color,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100',
    variants[variant],
    sizes[size],
    iconOnly && (size === 'sm' ? 'w-8 px-0' : size === 'md' ? 'w-9 px-0' : 'w-11 px-0'),
    className,
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={buttonStyles(variant, size, !children, className)}
      {...rest}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={size === 'lg' ? 18 : 16} /> : null}
      {children}
    </button>
  );
}

/** Link de navegação com aparência de botão (evita <a><button> aninhados). */
export function LinkButton({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: LinkProps & { variant?: Variant; size?: Size; icon?: IconName }) {
  return (
    <Link className={buttonStyles(variant, size, !children, className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'lg' ? 18 : 16} />}
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70',
        className,
      )}
      role="status"
      aria-label="Carregando"
    />
  );
}
