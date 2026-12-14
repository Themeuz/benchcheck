import type { DashboardDailyDto, DashboardDto, DashboardProfileDto } from '@benchcheck/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { cn, formatDuration, formatRelative, formatTime, parseDay } from '../../shared/lib/format';
import { LinkButton } from '../../shared/ui/Button';
import { ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Group, LinkRow } from '../../shared/ui/Group';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { ProgressRing } from '../../shared/ui/ProgressRing';
import { useExecutions } from '../executions/api';
import { useDashboard } from './api';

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

  if (dashboard.isPending) return <PageLoader />;
  if (dashboard.error) return <ErrorNotice message={errorMessage(dashboard.error)} />;
  const d = dashboard.data;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="title-large">Painel</h1>
          <p className="mt-1 text-[17px] text-ink-2">
            Visão geral da bancada nos últimos {d.windowDays} dias.
          </p>
        </div>
        <p className="footnote" aria-live="polite">
          Atualizado às {formatTime(d.generatedAt)}
        </p>
      </header>

      <section
        aria-label="Indicadores"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          icon="play"
          tone="action"
          label="Em andamento"
          value={String(d.inProgress)}
          caption={
            d.inProgress === 0 ? 'Nenhuma máquina na bancada agora' : 'Máquinas na bancada agora'
          }
          to="/executions"
        />
        <MetricCard
          icon="check"
          tone="done"
          label="Concluídos em 7 dias"
          value={String(d.completedLast7Days)}
          caption={
            <WeekComparison current={d.completedLast7Days} previous={d.completedPrevious7Days} />
          }
        />
        <MetricCard
          icon="clock"
          tone="neutral"
          label="Tempo médio"
          value={d.averageDurationMinutes === null ? '—' : formatDuration(d.averageDurationMinutes)}
          caption={
            d.averageDurationMinutes === null
              ? `Sem atendimentos concluídos em ${d.windowDays} dias`
              : `Do início à conclusão, em ${plural(d.completedInWindow, 'atendimento', 'atendimentos')}`
          }
        />
        <MetricCard
          icon="alert"
          tone={d.completedWithPendingInWindow > 0 ? 'important' : 'neutral'}
          label="Com pendência"
          value={
            d.completedInWindow === 0
              ? '—'
              : `${d.completedWithPendingInWindow} de ${d.completedInWindow}`
          }
          caption={
            d.completedInWindow === 0
              ? `Sem atendimentos concluídos em ${d.windowDays} dias`
              : d.completedWithPendingInWindow === 0
                ? 'Todos concluídos sem pendências'
                : 'Concluídos com itens não obrigatórios em aberto'
          }
        />
      </section>

      <DailyChart daily={d.daily} windowDays={d.windowDays} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <ByProfile profiles={d.byProfile} windowDays={d.windowDays} />

        <section className="space-y-3">
          <div className="flex items-end justify-between px-1">
            <h2 className="headline">Em andamento</h2>
            {(running.data?.length ?? 0) > 0 && (
              <Link
                to="/executions"
                className="text-[14px] font-medium text-action hover:underline"
              >
                Ver todos
              </Link>
            )}
          </div>
          {running.data && running.data.length > 0 ? (
            <Group>
              {running.data.slice(0, 5).map((e) => (
                <LinkRow
                  key={e.id}
                  to={`/executions/${e.id}`}
                  leading={
                    <ProgressRing
                      percent={e.percent}
                      size={34}
                      stroke={4}
                      label={`${e.percent}%`}
                    />
                  }
                  title={<span className="font-medium">{e.asset.hostname}</span>}
                  subtitle={`${e.profileName}, iniciado ${formatRelative(e.startedAt)}`}
                  trailing={<span className="text-[15px] tabular-nums">{e.percent}%</span>}
                />
              ))}
            </Group>
          ) : (
            <Card className="flex flex-col items-center gap-4 px-6 py-10 text-center">
              <p className="text-[15px] text-ink-2">Nenhum atendimento em andamento.</p>
              <LinkButton to="/executions/new" variant="primary" icon="plus">
                Novo atendimento
              </LinkButton>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-group bg-surface shadow-float', className)}>{children}</div>;
}

type Tone = 'action' | 'done' | 'important' | 'neutral';
const toneIcon: Record<Tone, string> = {
  action: 'bg-action-soft text-action',
  done: 'bg-done-soft text-done',
  important: 'bg-important-soft text-important',
  neutral: 'bg-fill text-ink-2',
};

function MetricCard({
  icon,
  tone,
  label,
  value,
  caption,
  to,
}: {
  icon: IconName;
  tone: Tone;
  label: string;
  value: string;
  caption: ReactNode;
  to?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        <span
          className={cn('flex size-8 items-center justify-center rounded-[9px]', toneIcon[tone])}
        >
          <Icon name={icon} size={17} />
        </span>
        <span className="text-[14px] font-medium text-ink-2">{label}</span>
        {to && <Icon name="chevronRight" size={15} className="ml-auto text-ink-3" />}
      </div>
      <p className="mt-4 text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
        {value}
      </p>
      <div className="footnote mt-2">{caption}</div>
    </>
  );
  const className = 'block p-5';
  return (
    <Card className={cn(to && 'transition-colors hover:bg-fill/40')}>
      {to ? (
        <Link to={to} className={cn(className, 'rounded-group')}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </Card>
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
          <p className="footnote mt-0.5">
            Últimos {windowDays} dias, pela data de conclusão ou cancelamento.
          </p>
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

      {total === 0 ? (
        <p className="mt-6 rounded-[12px] bg-fill/60 px-4 py-10 text-center text-[15px] text-ink-2">
          Nenhum atendimento finalizado nos últimos {windowDays} dias. O gráfico se preenche
          conforme os atendimentos forem concluídos.
        </p>
      ) : (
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
                      className="flex flex-col overflow-hidden rounded-[5px] transition-opacity group-hover:opacity-80"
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
      <h2 className="headline px-1">Por empresa</h2>
      <Card className="p-5">
        {profiles.length === 0 ? (
          <p className="py-6 text-center text-[15px] text-ink-2">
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

  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <Link
          to={`/profiles/${p.profileId}`}
          className="truncate text-[15px] font-medium hover:text-action"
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
