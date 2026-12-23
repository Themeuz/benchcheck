import type { ReactNode } from 'react';
import { Brand } from '../../shared/ui/Brand';

/** Cartão centralizado das telas sem barra lateral (entrar e trocar senha). */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex justify-center">
          <Brand to="/login" />
        </div>
        <div className="rounded-group bg-surface px-6 pt-7 pb-6 shadow-float sm:px-8">
          <h1 className="title-2 text-center">{title}</h1>
          {description && (
            <p className="mt-1.5 text-center text-[14px] text-ink-2">{description}</p>
          )}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
