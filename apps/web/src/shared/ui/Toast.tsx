import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { cn } from '../lib/format';
import { Icon } from './Icon';

interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'error';
}

const ToastContext = createContext<{
  show: (message: string, tone?: ToastItem['tone']) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const show = useCallback((message: string, tone: ToastItem['tone'] = 'default') => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(
      () => setItems((list) => list.filter((t) => t.id !== id)),
      tone === 'error' ? 6000 : 2800,
    );
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="no-print pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2 px-4"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex max-w-md animate-[toast-in_300ms_var(--ease-spring)] items-center gap-2.5 rounded-full px-5 py-2.5 text-[14px] font-medium shadow-sheet backdrop-blur-xl',
              t.tone === 'error' ? 'bg-critical text-on-critical' : 'bg-ink/90 text-canvas',
            )}
          >
            <Icon name={t.tone === 'error' ? 'alert' : 'check'} size={16} strokeWidth={2.4} />
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast fora do ToastProvider');
  return ctx;
}
