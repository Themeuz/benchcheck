import { Fragment } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon';

export interface Crumb {
  label: string;
  to?: string;
}

/** Trilha de navegação: o último item é a página atual e não vira link. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Trilha de navegação" className="text-[13px] text-ink-2">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={`${c.label}-${i}`}>
              <li className="min-w-0">
                {c.to && !last ? (
                  <Link to={c.to} className="hover:text-action hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current={last ? 'page' : undefined} className="block truncate">
                    {c.label}
                  </span>
                )}
              </li>
              {!last && (
                <li aria-hidden="true" className="text-ink-3">
                  <Icon name="chevronRight" size={12} />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
