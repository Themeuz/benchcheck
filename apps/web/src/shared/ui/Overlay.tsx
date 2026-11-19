import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/format';
import { Button } from './Button';

function useOverlayBehavior(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Depende apenas de `open`: o foco inicial não pode "pular" a cada re-render do pai.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const focusable = panelRef.current?.querySelector<HTMLElement>(
      'input, textarea, select, button:not([data-close])',
    );
    focusable?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open]);
  return panelRef;
}

/** Painel lateral (editor de item, detalhes). */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panelRef = useOverlayBehavior(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 animate-[fade-in_200ms_ease] bg-black/20"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className="relative m-2 flex w-full max-w-[520px] animate-[sheet-in_320ms_var(--ease-spring)] flex-col overflow-hidden rounded-sheet bg-surface shadow-sheet"
      >
        <header className="flex items-center justify-between gap-3 border-b border-hairline px-6 py-4">
          <h2 className="headline truncate">{title}</h2>
          <Button
            variant="ghost"
            size="sm"
            icon="x"
            aria-label="Fechar"
            data-close
            onClick={onClose}
          />
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <footer className="flex items-center justify-end gap-2 border-t border-hairline px-6 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Diálogo centralizado (confirmações). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const panelRef = useOverlayBehavior(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 animate-[fade-in_200ms_ease] bg-black/25 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative flex max-h-[90vh] w-full animate-[toast-in_260ms_var(--ease-spring)] flex-col overflow-hidden rounded-sheet bg-surface shadow-sheet',
          wide ? 'max-w-[560px]' : 'max-w-[420px]',
        )}
      >
        <div className="overflow-y-auto px-6 pt-6 pb-5">
          <h2 className="title-2 mb-2">{title}</h2>
          {children}
        </div>
        {footer && (
          <footer className="flex items-center justify-end gap-2 px-6 pb-5">{footer}</footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
