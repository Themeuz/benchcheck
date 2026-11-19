import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { cn } from '../shared/lib/format';
import { LinkButton } from '../shared/ui/Button';

const nav = [
  { to: '/', label: 'Atendimentos', end: true },
  { to: '/profiles', label: 'Perfis', end: false },
];

export function Layout() {
  const location = useLocation();
  const onRun = /^\/executions\/(?!new)[^/]+/.test(location.pathname);

  return (
    <div className="min-h-dvh">
      <header className="no-print sticky top-0 z-40 border-b border-black/[0.06] bg-canvas/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-4 px-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2 rounded-lg">
            <img src="/favicon.svg" alt="" className="size-7" />
            <span className="hidden text-[17px] font-semibold tracking-[-0.02em] sm:inline">
              BenchCheck
            </span>
          </Link>

          <nav
            aria-label="Principal"
            className="flex items-center gap-1 rounded-full bg-black/[0.04] p-[3px]"
          >
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-full px-3.5 py-1 text-[14px] font-medium transition-[background-color,color,box-shadow] duration-200',
                    isActive || (item.to === '/' && location.pathname.startsWith('/executions'))
                      ? 'bg-surface text-ink shadow-[0_1px_3px_rgb(0_0_0/0.08)]'
                      : 'text-ink-2 hover:text-ink',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto">
            {!onRun && (
              <LinkButton to="/executions/new" variant="primary" size="sm" icon="plus">
                <span className="hidden sm:inline">Novo atendimento</span>
                <span className="sm:hidden">Novo</span>
              </LinkButton>
            )}
          </div>
        </div>
      </header>

      <ScrollRestoration />
      <main className="mx-auto max-w-[1120px] px-4 pt-8 pb-24 sm:px-8 sm:pt-10">
        <Outlet />
      </main>
    </div>
  );
}
