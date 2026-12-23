import type { DashboardDailyDto, DashboardDto, DashboardProfileDto } from '@benchcheck/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { cn, formatDuration, formatRelative, formatTime, parseDay } from '../../shared/lib/format';
import { LinkButton } from '../../shared/ui/Button';
import { CtaBand } from '../../shared/ui/CtaBand';
import { ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Group, LinkRow } from '../../shared/ui/Group';
import { Icon } from '../../shared/ui/Icon';
import { ProgressRing } from '../../shared/ui/ProgressRing';
import { useExecutions } from '../executions/api';
import { useDashboard } from './api';
import { useCan } from '../session/api';

const shortDay = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const longDay = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** Painel da bancada: só dados reais, calculados no servidor. Sem dado, o bloco diz isso. */
export function DashboardPage() {
  const dashboard = useDashboard();
  const running = useExecutions({ status: 'in_progress', limit: 50 });
  const canManageProfiles = useCan('profiles:manage');

  if (dashboard.isPending) return <PageLoader />;
  if (dashboard.error) return <ErrorNotice message={errorMessage(dashboard.error)} />;
  const d = dashboard.data;

  const finished = d.completedInWindow + d.abortedInWindow;
  const none = d.completedInWindow === 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="title-large">Painel</h1>
          <p className="mt-1 text-ink-2">
            Últimos {d.windowDays} dias, atualizado às {formatTime(d.generatedAt)}
          </p>
        </div>
        <LinkButton to="/executions/new" variant="primary" icon="plus">
          Iniciar atendimento
        </LinkButton>
      </header>

      <Card className="overflow-hidden">
        <dl className="grid grid-cols-2 gap-px bg-hairline lg:grid-cols-4">
          <Metric label="Em andamento" value={String(d.inProgress)} caption="Na bancada agora" />
          <Metric
            label="Concluídos em 7 dias"
            value={String(d.completedLast7Days)}
            caption={
              <WeekComparison current={d.completedLast7Days} previous={d.completedPrevious7Days} />
            }
          />
          <Metric
            label="Tempo médio"
            value={
              d.averageDurationMinutes === null ? '—' : formatDuration(d.averageDurationMinutes)
            }
            caption={none ? 'Nenhum concluído' : 'Do início à conclusão'}
          />
          <Metric
            label="Com pendência"
            value={none ? '—' : `${d.completedWithPendingInWindow} de ${d.completedInWindow}`}
            caption={none ? 'Nenhum concluído' : 'Concluídos com itens em aberto'}
          />
        </dl>
      </Card>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <h2 className="headline">Máquinas na bancada</h2>
            {(running.data?.length ?? 0) > 5 && (
              <Link
                to="/executions"
                className="text-[13px] font-medium text-action hover:underline"
              >
                Ver todas
              </Link>
            )}
          </div>
          {running.error ? (
            <ErrorNotice message={errorMessage(running.error)} />
          ) : running.data && running.data.length > 0 ? (
            <Group>
              {running.data.slice(0, 5).map((e) => (
                <LinkRow
                  key={e.id}
                  to={`/executions/${e.id}`}
                  leading={
                    <ProgressRing
                      percent={e.percent}
                      size={28}
                      stroke={3.5}
                      label={`${e.percent}%`}
                    />
                  }
                  title={<span className="font-medium">{e.asset.hostname}</span>}
                  subtitle={`${e.profileName}, iniciado ${formatRelative(e.startedAt)}`}
                  trailing={<span className="tabular-nums">{e.percent}%</span>}
                />
              ))}
            </Group>
          ) : running.data ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-ink-2">Nenhum atendimento em andamento.</p>
              <LinkButton to="/executions/new" size="sm" icon="plus">
                Novo atendimento
              </LinkButton>
            </Card>
          ) : null}
        </section>

        <ByProfile profiles={d.byProfile} windowDays={d.windowDays} />
      </div>

      {finished > 0 ? (
        <DailyChart daily={d.daily} windowDays={d.windowDays} />
      ) : (
        <p className="footnote">
          O gráfico por dia aparece depois do primeiro atendimento concluído ou cancelado.
        </p>
      )}

      <CtaBand
        title="Próxima máquina na bancada?"
        description="Escolha a empresa, informe o hostname e o checklist dela abre pronto para conferir."
        actions={
          <>
            <LinkButton to="/executions/new" variant="primary" icon="plus">
              Iniciar atendimento
            </LinkButton>
            <LinkButton to="/executions">Ver histórico</LinkButton>
          </>
        }
        links={[
          ...(canManageProfiles ? [{ label: 'Perfis das empresas', to: '/profiles' }] : []),
          { label: 'Comandos PowerShell e CMD', to: '/commands' },
        ]}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-group bg-surface shadow-float', className)}>{children}</div>;
}

function Metric({ label, value, caption }: { label: string; value: string; caption: ReactNode }) {
  return (
    <div className="bg-surface p-4 sm:p-5">
      <dt className="text-[13px] font-medium text-ink-2">{label}</dt>
      <dd className="mt-2 text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
        {value}
      </dd>
      <dd className="footnote mt-2">{caption}</dd>
    </div>
  );
}

function WeekComparison({ current, previous }: { current: number; previous: number }) {
  if (current === 0 && previous === 0) return <>Nenhum nos últimos 14 dias</>;
  const diff = current - previous;
  if (diff === 0) return <>Igual aos 7 dias anteriores</>;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon
        name={diff > 0 ? 'arrowUp' : 'arrowDown'}
        size={13}
        strokeWidth={2.2}
        className={diff > 0 ? 'text-done' : 'text-ink-2'}
      />
      {Math.abs(diff)} {diff > 0 ? 'a mais' : 'a menos'} que nos 7 dias anteriores
    </span>
  );
}

/* ------------------------------ gráficos ----------------------------- */

function Legend({ items }: { items: Array<{ label: string; className: string }> }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-full', i.className)} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function DailyChart({ daily, windowDays }: { daily: DashboardDailyDto[]; windowDays: number }) {
  const max = Math.max(0, ...daily.map((x) => x.completed + x.aborted));
  const total = daily.reduce((n, x) => n + x.completed + x.aborted, 0);
  const ticks = [0, Math.floor((daily.length - 1) / 2), daily.length - 1];

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="headline">Atendimentos finalizados por dia</h2>
          <p className="footnote mt-0.5">Últimos {windowDays} dias</p>
        </div>
        {total > 0 && (
          <Legend
            items={[
              { label: 'Concluídos', className: 'bg-brand-green' },
              { label: 'Cancelados', className: 'bg-ink-3/60' },
            ]}
          />
        )}
      </div>

      {total > 0 && (
        <>
          <div className="mt-6 flex h-44 items-end gap-[3px] sm:gap-1.5" aria-hidden="true">
            {daily.map((x) => {
              const sum = x.completed + x.aborted;
              const date = parseDay(x.day);
              return (
                <div
                  key={x.day}
                  className="group flex h-full min-w-0 flex-1 flex-col justify-end"
                  title={`${longDay.format(date)}: ${x.completed} concluído(s), ${x.aborted} cancelado(s)`}
                >
                  {sum === 0 ? (
                    <div className="h-[3px] rounded-full bg-fill-strong" />
                  ) : (
                    <div
                      className="flex flex-col overflow-hidden rounded-tag transition-opacity group-hover:opacity-80"
                      style={{ height: `${Math.max(6, (sum / max) * 100)}%` }}
                    >
                      {x.aborted > 0 && <div className="bg-ink-3/60" style={{ flex: x.aborted }} />}
                      {x.completed > 0 && (
                        <div className="bg-brand-green" style={{ flex: x.completed }} />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div
            className="mt-2 flex justify-between text-[12px] text-ink-3 tabular-nums"
            aria-hidden="true"
          >
            {ticks.map((i) => (
              <span key={i}>{shortDay.format(parseDay(daily[i]!.day))}</span>
            ))}
          </div>
          <table className="sr-only">
            <caption>Atendimentos finalizados por dia</caption>
            <thead>
              <tr>
                <th>Dia</th>
                <th>Concluídos</th>
                <th>Cancelados</th>
              </tr>
            </thead>
            <tbody>
              {daily
                .filter((x) => x.completed + x.aborted > 0)
                .map((x) => (
                  <tr key={x.day}>
                    <td>{longDay.format(parseDay(x.day))}</td>
                    <td>{x.completed}</td>
                    <td>{x.aborted}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}

function ByProfile({
  profiles,
  windowDays,
}: {
  profiles: DashboardDto['byProfile'];
  windowDays: number;
}) {
  const max = Math.max(1, ...profiles.map((p) => p.total));
  return (
    <section className="space-y-3">
      <h2 className="headline">Por empresa</h2>
      <Card className="p-5">
        {profiles.length === 0 ? (
          <p className="py-6 text-center text-[14px] text-ink-2">
            Nenhum atendimento nos últimos {windowDays} dias.
          </p>
        ) : (
          <>
            <ul className="space-y-4">
              {profiles.map((p) => (
                <ProfileBar key={p.profileId} profile={p} max={max} />
              ))}
            </ul>
            <div className="mt-5 border-t border-hairline pt-3">
              <Legend
                items={[
                  { label: 'Em andamento', className: 'bg-brand-blue' },
                  { label: 'Concluídos', className: 'bg-brand-green' },
                  { label: 'Cancelados', className: 'bg-ink-3/60' },
                ]}
              />
            </div>
          </>
        )}
      </Card>
    </section>
  );
}

function ProfileBar({ profile: p, max }: { profile: DashboardProfileDto; max: number }) {
  const parts = [
    { n: p.inProgress, className: 'bg-brand-blue', label: 'em andamento' },
    { n: p.completed, className: 'bg-brand-green', label: 'concluídos' },
    { n: p.aborted, className: 'bg-ink-3/60', label: 'cancelados' },
  ].filter((x) => x.n > 0);
  const description = parts.map((x) => `${x.n} ${x.label}`).join(', ');
  // Quem não edita perfis vai para os atendimentos da empresa.
  const canManageProfiles = useCan('profiles:manage');

  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <Link
          to={
            canManageProfiles ? `/profiles/${p.profileId}` : `/executions?profileId=${p.profileId}`
          }
          className="truncate text-[14px] font-medium hover:text-action"
        >
          {p.profileName}
        </Link>
        <span className="shrink-0 text-[14px] text-ink-2 tabular-nums">{p.total}</span>
      </div>
      <div
        className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-fill"
        role="img"
        aria-label={`${p.profileName}: ${description}`}
        title={description}
      >
        <div className="flex h-full gap-px" style={{ width: `${(p.total / max) * 100}%` }}>
          {parts.map((x) => (
            <div key={x.label} className={x.className} style={{ flex: x.n }} />
          ))}
        </div>
      </div>
    </li>
  );
}
