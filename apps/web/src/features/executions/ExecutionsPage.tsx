import type { ExecutionStatus, ExecutionSummaryDto } from '@benchcheck/contracts';
import { useDeferredValue, useState } from 'react';
import { errorMessage } from '../../shared/lib/api';
import { formatDateTime, formatRelative } from '../../shared/lib/format';
import { LinkButton } from '../../shared/ui/Button';
import { Badge, EmptyState, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Segmented, TextField } from '../../shared/ui/Field';
import { Group, LinkRow } from '../../shared/ui/Group';
import { ProgressRing } from '../../shared/ui/ProgressRing';
import { useProfiles } from '../profiles/api';
import { useExecutions } from './api';
import { statusLabel, statusTone } from './status';

type HistoryFilter = 'all' | Exclude<ExecutionStatus, 'in_progress'>;

function assetLine(e: ExecutionSummaryDto) {
  return [e.asset.assetTag && `Patrimônio ${e.asset.assetTag}`, e.asset.model]
    .filter(Boolean)
    .join(', ');
}

export function ExecutionsPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const deferredSearch = useDeferredValue(search.trim());

  const running = useExecutions({ status: 'in_progress', limit: 50 });
  const history = useExecutions({
    search: deferredSearch || undefined,
    status: filter === 'all' ? undefined : filter,
    limit: 100,
  });
  const profiles = useProfiles();

  if (running.isPending || profiles.isPending) return <PageLoader />;
  if (running.error) return <ErrorNotice message={errorMessage(running.error)} />;

  const hasNothing =
    running.data.length === 0 && !deferredSearch && filter === 'all' && history.data?.length === 0;
  const finished = (history.data ?? []).filter((e) => e.status !== 'in_progress');

  return (
    <div className="space-y-10">
      <header>
        <h1 className="title-large">Atendimentos</h1>
        <p className="mt-1 text-[17px] text-ink-2">
          Cada máquina passa pelo checklist da empresa antes da entrega.
        </p>
      </header>

      {hasNothing ? (
        profiles.data?.length ? (
          <EmptyState
            icon="play"
            title="Nenhum atendimento ainda"
            description="Escolha a empresa, informe o hostname e o checklist dela aparece pronto para conferir."
            action={
              <LinkButton to="/executions/new" variant="primary" size="lg" icon="plus">
                Novo atendimento
              </LinkButton>
            }
          />
        ) : (
          <EmptyState
            icon="doc"
            title="Comece pelo perfil de uma empresa"
            description="O perfil guarda as regras e o checklist de formatação de cada cliente."
            action={
              <LinkButton to="/profiles/new" variant="primary" size="lg" icon="plus">
                Adicionar perfil
              </LinkButton>
            }
          />
        )
      ) : (
        <>
          {running.data.length > 0 && (
            <Group header={`Em andamento (${running.data.length})`}>
              {running.data.map((e) => (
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
          )}

          <section className="space-y-3">
            <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="title-2">Histórico</h2>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <TextField
                  type="search"
                  placeholder="Buscar hostname, patrimônio, série ou empresa"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Buscar no histórico"
                  className="h-9 sm:w-80"
                />
                <Segmented<HistoryFilter>
                  ariaLabel="Filtrar por status"
                  size="sm"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'completed', label: 'Concluídos' },
                    { value: 'aborted', label: 'Cancelados' },
                  ]}
                />
              </div>
            </div>

            {finished.length === 0 ? (
              <p className="rounded-group bg-surface px-4 py-8 text-center text-ink-2 shadow-float">
                {deferredSearch || filter !== 'all'
                  ? 'Nenhum atendimento encontrado com esses filtros.'
                  : 'Os atendimentos finalizados aparecem aqui.'}
              </p>
            ) : (
              <Group>
                {finished.map((e) => (
                  <LinkRow
                    key={e.id}
                    to={`/executions/${e.id}`}
                    title={
                      <span className="flex items-center gap-2">
                        <span className="font-medium">{e.asset.hostname}</span>
                        <span className="text-ink-2">{e.profileName}</span>
                      </span>
                    }
                    subtitle={[formatDateTime(e.finishedAt), assetLine(e)]
                      .filter(Boolean)
                      .join(', ')}
                    trailing={<Badge tone={statusTone[e.status]}>{statusLabel[e.status]}</Badge>}
                  />
                ))}
              </Group>
            )}
          </section>
        </>
      )}
    </div>
  );
}
