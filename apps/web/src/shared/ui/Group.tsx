import type { HTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../lib/format';
import { Icon } from './Icon';

/** Lista agrupada "inset" (padrão Ajustes do iOS/macOS). */
export function Group({
  header,
  footer,
  aside,
  children,
  className,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      {(header || aside) && (
        <div className="flex items-end justify-between gap-3 px-4 pb-2">
          {header && <h2 className="text-[13px] font-medium text-ink-2">{header}</h2>}
          {aside}
        </div>
      )}
      <div className="overflow-hidden rounded-group bg-surface shadow-float">{children}</div>
      {footer && <p className="footnote px-4 pt-2">{footer}</p>}
    </section>
  );
}

type RowBase = {
  leading?: ReactNode;
  trailing?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  className?: string;
  chevron?: boolean;
};

const rowClass =
  'group/row relative flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left ' +
  "after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-hairline last:after:hidden after:content-['']";

function RowInner({ leading, trailing, title, subtitle, chevron }: RowBase) {
  return (
    <>
      {leading && <div className="flex shrink-0 items-center">{leading}</div>}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] text-ink">{title}</div>
        {subtitle && <div className="footnote mt-0.5 truncate">{subtitle}</div>}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2 text-ink-2">{trailing}</div>}
      {chevron && <Icon name="chevronRight" size={16} className="shrink-0 text-ink-3" />}
    </>
  );
}

export function Row(props: RowBase & HTMLAttributes<HTMLDivElement>) {
  const { leading, trailing, title, subtitle, chevron, className, ...rest } = props;
  return (
    <div className={cn(rowClass, className)} {...rest}>
      <RowInner {...{ leading, trailing, title, subtitle, chevron }} />
    </div>
  );
}

export function LinkRow({ to, ...props }: RowBase & { to: string }) {
  return (
    <Link
      to={to}
      className={cn(rowClass, 'transition-colors hover:bg-fill/60 active:bg-fill', props.className)}
    >
      <RowInner chevron {...props} />
    </Link>
  );
}

export function ButtonRow({ onClick, ...props }: RowBase & { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(rowClass, 'transition-colors hover:bg-fill/60 active:bg-fill', props.className)}
    >
      <RowInner {...props} />
    </button>
  );
}
