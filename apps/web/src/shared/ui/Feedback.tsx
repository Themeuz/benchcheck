import type { ReactNode } from 'react';
import { cn } from '../lib/format';
import { Spinner } from './Button';
import { Icon, type IconName } from './Icon';

type Tone = 'neutral' | 'action' | 'done' | 'critical' | 'important';

const tones: Record<Tone, string> = {
  neutral: 'bg-fill text-ink-2',
  action: 'bg-action-soft text-action',
  done: 'bg-done-soft text-done',
  critical: 'bg-critical-soft text-critical',
  important: 'bg-important-soft text-important',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[12px] font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} size={12} strokeWidth={2.2} />}
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: IconName;
  title: string;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-surface text-ink-3 shadow-float">
        <Icon name={icon} size={26} />
      </div>
      <h3 className="headline">{title}</h3>
      <p className="mt-1 max-w-sm text-[15px] text-ink-2">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageLoader() {
  return (
    <div className="flex justify-center py-24 text-ink-3">
      <Spinner className="size-6" />
    </div>
  );
}

export function ErrorNotice({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div
      className="flex items-start gap-3 rounded-group bg-critical-soft px-4 py-3 text-[14px] text-critical"
      role="alert"
    >
      <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">{message}</div>
      {action}
    </div>
  );
}
