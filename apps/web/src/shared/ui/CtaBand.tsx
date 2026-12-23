import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** Bloco de fechamento da página: a próxima ação e atalhos para as outras áreas. */
export function CtaBand({
  title,
  description,
  actions,
  links,
}: {
  title: string;
  description: string;
  actions: ReactNode;
  links?: Array<{ label: string; to: string }>;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-group bg-surface p-5 shadow-float sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-6"
    >
      <div>
        <h2 className="headline">{title}</h2>
        <p className="mt-1 text-[14px] text-ink-2">{description}</p>
        {links && links.length > 0 && (
          <nav aria-label="Outras áreas" className="mt-3">
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="font-medium text-action hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 sm:mt-0 sm:shrink-0">{actions}</div>
    </section>
  );
}
