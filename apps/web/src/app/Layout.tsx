import { userRoleLabels } from '@benchcheck/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { commandShells, defaultCommandsPath, topicPath } from '../features/commands/catalog';
import { useExecutions } from '../features/executions/api';
import { useCurrentUser, useLogout } from '../features/session/api';
import { cn, initials } from '../shared/lib/format';
import { useTheme, type ThemePreference } from '../shared/lib/theme';
import { Brand } from '../shared/ui/Brand';
import { Button, LinkButton } from '../shared/ui/Button';
import { Icon, type IconName } from '../shared/ui/Icon';
import { navItems } from './navigation';

const SIDEBAR_KEY = 'benchcheck:sidebar';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

/** Estrutura do app: barra lateral no computador; barra superior com menu no celular. */
export function Layout() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, value ? 'expanded' : 'collapsed');
      } catch {
        /* sem armazenamento: vale só nesta aba */
      }
      return !value;
    });
  };

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  return (
    <div className="min-h-dvh lg:flex">
      <aside
        className={cn(
          'no-print sticky top-0 hidden h-dvh shrink-0 border-r border-hairline bg-sidebar lg:block',
          'transition-[width] duration-300 ease-[var(--ease-spring)]',
          collapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </aside>

      <header className="no-print sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-hairline bg-canvas/80 px-3 backdrop-blur-xl backdrop-saturate-150 lg:hidden">
        <Button
          variant="ghost"
          icon="menu"
          aria-label="Abrir menu"
          onClick={() => setDrawerOpen(true)}
        />
        <Brand />
        <div className="ml-auto">
          <LinkButton to="/executions/new" variant="primary" size="sm" icon="plus">
            Novo
          </LinkButton>
        </div>
      </header>

      {drawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div
            className="absolute inset-0 animate-[fade-in_200ms_ease] bg-scrim"
            onClick={closeDrawer}
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] animate-[drawer-in_320ms_var(--ease-spring)] border-r border-hairline bg-sidebar shadow-sheet">
            <SidebarContent collapsed={false} onNavigate={closeDrawer} onClose={closeDrawer} />
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <ScrollRestoration />
        <main className="mx-auto max-w-[1120px] px-4 pt-8 pb-24 sm:px-8 sm:pt-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  collapsed,
  onToggleCollapsed,
  onNavigate,
  onClose,
}: {
  collapsed: boolean;
  onToggleCollapsed?: () => void;
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const { pathname } = useLocation();
  const me = useCurrentUser();
  const running = useExecutions({ status: 'in_progress', limit: 50 });
  const runningCount = running.data?.length ?? 0;
  const items = navItems.filter((item) => me.data?.permissions.includes(item.permission));

  return (
    <div className="flex h-full flex-col px-3 pt-3 pb-3">
      <div className={cn('flex h-11 items-center gap-2', collapsed ? 'justify-center' : 'pl-2')}>
        {!collapsed && <Brand />}
        {onToggleCollapsed && (
          <Button
            variant="ghost"
            size="sm"
            icon="sidebar"
            className={collapsed ? undefined : 'ml-auto'}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-expanded={!collapsed}
            onClick={onToggleCollapsed}
          />
        )}
        {onClose && (
          <Button
            variant="ghost"
            size="sm"
            icon="x"
            className="ml-auto"
            aria-label="Fechar menu"
            autoFocus
            onClick={onClose}
          />
        )}
      </div>

      <LinkButton
        to="/executions/new"
        variant="primary"
        icon="plus"
        onClick={onNavigate}
        title={collapsed ? 'Novo atendimento' : undefined}
        aria-label={collapsed ? 'Novo atendimento' : undefined}
        className={cn('mt-3 mb-4', collapsed ? 'self-center' : 'w-full')}
      >
        {collapsed ? undefined : 'Novo atendimento'}
      </LinkButton>

      <nav
        aria-label="Principal"
        className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1 pb-1"
      >
        {items.map((item) => {
          const active = item.match(pathname);
          const showCount = item.to === '/executions' && runningCount > 0;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              aria-label={collapsed ? item.label : undefined}
              title={collapsed ? item.label : undefined}
              className={navLinkClass(active, collapsed)}
            >
              <Icon name={item.icon} size={18} />
              {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
              {showCount &&
                (collapsed ? (
                  <span className="absolute top-1.5 right-2.5 size-2 rounded-full bg-action" />
                ) : (
                  <span
                    className="min-w-5 rounded-full bg-fill-strong px-1.5 text-center text-[12px] text-ink-2 tabular-nums"
                    title={`${runningCount} em andamento`}
                  >
                    {runningCount}
                  </span>
                ))}
            </Link>
          );
        })}
        <CommandsNav collapsed={collapsed} pathname={pathname} onNavigate={onNavigate} />
      </nav>

      <div className="space-y-1 pt-3">
        <ThemeSwitch collapsed={collapsed} />
        {me.data && <AccountBlock collapsed={collapsed} onNavigate={onNavigate} />}
      </div>
    </div>
  );
}

/** Quem está usando, com trocar senha e sair. No modo local, avisa que não há login. */
function AccountBlock({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const me = useCurrentUser();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me.data) return null;
  const { name, role, mode } = me.data;
  const local = mode === 'local';
  const leave = () =>
    logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });

  return (
    <div className="border-t border-hairline pt-2">
      <div
        className={cn(
          'flex items-center gap-3 rounded-control p-2',
          collapsed && 'justify-center px-0',
        )}
        title={collapsed ? `${name}, ${userRoleLabels[role]}` : undefined}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-[13px] font-semibold text-action">
          {initials(name)}
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[14px] leading-tight font-medium">{name}</p>
            <p className="truncate text-[12px] text-ink-2">
              {local ? 'Modo local, sem login' : userRoleLabels[role]}
            </p>
          </div>
        )}
      </div>
      {local ? (
        !collapsed && (
          <p className="footnote px-2 pb-1">
            Enquanto nenhuma conta existir, o sistema abre sem login neste computador.
          </p>
        )
      ) : (
        <div className={cn('flex gap-1', collapsed ? 'flex-col items-center' : 'px-1')}>
          <Link
            to="/account/password"
            onClick={onNavigate}
            title="Trocar senha"
            aria-label={collapsed ? 'Trocar senha' : undefined}
            className={cn(navLinkClass(false, collapsed), collapsed ? 'w-9' : 'flex-1 px-2')}
          >
            <Icon name="key" size={16} />
            {!collapsed && <span className="truncate">Trocar senha</span>}
          </Link>
          <button
            type="button"
            onClick={leave}
            disabled={logout.isPending}
            title="Sair"
            aria-label={collapsed ? 'Sair' : undefined}
            className={cn(navLinkClass(false, collapsed), collapsed ? 'w-9' : 'px-2')}
          >
            <Icon name="arrowUp" size={16} className="rotate-90" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      )}
    </div>
  );
}

const navLinkClass = (active: boolean, collapsed: boolean) =>
  cn(
    'relative flex h-9 shrink-0 items-center gap-3 rounded-control text-[14px] font-medium transition-colors duration-150',
    collapsed ? 'justify-center' : 'px-3',
    active ? 'bg-surface text-action' : 'text-ink-2 hover:bg-fill hover:text-ink',
  );

const CLOSED_SHELLS_KEY = 'benchcheck:commands-closed';

function readClosedShells(): string[] {
  try {
    return (localStorage.getItem(CLOSED_SHELLS_KEY) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
}

/** Comandos para consulta: PowerShell e CMD, cada um com seus temas. */
function CommandsNav({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
}) {
  const [closed, setClosed] = useState(readClosedShells);

  if (collapsed) {
    const active = pathname.startsWith('/commands');
    return (
      <Link
        to={defaultCommandsPath}
        aria-label="Comandos"
        aria-current={active ? 'page' : undefined}
        title="Comandos"
        className={navLinkClass(active, true)}
      >
        <Icon name="terminal" size={18} />
      </Link>
    );
  }

  const toggle = (slug: string) => {
    const next = closed.includes(slug) ? closed.filter((s) => s !== slug) : [...closed, slug];
    setClosed(next);
    try {
      localStorage.setItem(CLOSED_SHELLS_KEY, next.join(','));
    } catch {
      /* sem armazenamento: vale só nesta aba */
    }
  };

  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <p className="px-3 pb-1 text-[12px] font-medium text-ink-3">Comandos</p>
      {commandShells.map((shell) => {
        const open = !closed.includes(shell.slug);
        const listId = `commands-${shell.slug}`;
        return (
          <div key={shell.slug}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => toggle(shell.slug)}
              className={cn(navLinkClass(false, false), 'w-full')}
            >
              <Icon name="terminal" size={18} />
              <span className="flex-1 text-left">{shell.label}</span>
              <Icon
                name="chevronRight"
                size={14}
                className={cn('transition-transform duration-150', open && 'rotate-90')}
              />
            </button>
            <ul id={listId} hidden={!open} className="mb-1 ml-[21px] border-l border-hairline pl-2">
              {shell.topics.map((topic) => {
                const to = topicPath(shell.slug, topic.slug);
                const active = pathname === to;
                return (
                  <li key={topic.slug}>
                    <Link
                      to={to}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-8 items-center rounded-control px-3 text-[13px] font-medium transition-colors duration-150',
                        active
                          ? 'bg-surface text-action'
                          : 'text-ink-2 hover:bg-fill hover:text-ink',
                      )}
                    >
                      {topic.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

const themeOptions: Array<{ value: ThemePreference; label: string; icon: IconName }> = [
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Escuro', icon: 'moon' },
  { value: 'system', label: 'Automático', icon: 'monitor' },
];

function ThemeSwitch({ collapsed }: { collapsed: boolean }) {
  const { preference, setPreference } = useTheme();
  const current = themeOptions.find((o) => o.value === preference) ?? themeOptions[2]!;

  if (collapsed) {
    const next = themeOptions[(themeOptions.indexOf(current) + 1) % themeOptions.length]!;
    return (
      <div className="flex justify-center">
        <Button
          variant="ghost"
          size="sm"
          icon={current.icon}
          aria-label={`Tema: ${current.label}. Mudar para ${next.label}`}
          title={`Tema: ${current.label}`}
          onClick={() => setPreference(next.value)}
        />
      </div>
    );
  }

  return (
    <div>
      <div
        role="radiogroup"
        aria-label="Tema"
        className="grid grid-cols-3 gap-0.5 rounded-control bg-fill p-[3px]"
      >
        {themeOptions.map((o) => {
          const selected = o.value === preference;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              title={o.label}
              onClick={() => setPreference(o.value)}
              className={cn(
                'flex h-7 items-center justify-center rounded-control transition-[background-color,color] duration-150',
                selected ? 'bg-raised text-ink shadow-control' : 'text-ink-2 hover:text-ink',
              )}
            >
              <Icon name={o.icon} size={15} />
              <span className="sr-only">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
