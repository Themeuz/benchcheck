import type { ExecutionStatus, ExecutionSummaryDto } from '@benchcheck/contracts';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { formatDateTime, formatRelative } from '../../shared/lib/format';
import { Button, LinkButton } from '../../shared/ui/Button';
import { CtaBand } from '../../shared/ui/CtaBand';
import { Badge, EmptyState, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Segmented, TextField } from '../../shared/ui/Field';
import { Group, LinkRow } from '../../shared/ui/Group';
import { ProgressRing } from '../../shared/ui/ProgressRing';
import { useProfiles } from '../profiles/api';
import { useCan } from '../session/api';
import { useExecutions } from './api';
import { statusLabel, statusTone } from './status';

/** 'trash': lixeira, só para quem pode excluir atendimentos. */
type HistoryFilter = 'all' | Exclude<ExecutionStatus, 'in_progress'> | 'trash';

function assetLine(e: ExecutionSummaryDto) {
  return [e.asset.assetTag && `Patrimônio ${e.asset.assetTag}`, e.asset.model]
    .filter(Boolean)
    .join(', ');
}

export function ExecutionsPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const deferredSearch = useDeferredValue(search.trim());
  // Filtro por empresa vem pelo endereço, para os links do perfil e do atendimento caírem aqui.
  const [params, setParams] = useSearchParams();
  const profileId = params.get('profileId') ?? undefined;

  const running = useExecutions({ status: 'in_progress', profileId, limit: 50 });
  const canSeeTrash = useCan('executions:delete');
  const canManageProfiles = useCan('profiles:manage');
  const trash = filter === 'trash';
  const history = useExecutions({
    profileId,
    search: deferredSearch || undefined,
    status: filter === 'all' || trash ? undefined : filter,
    deleted: trash ? 'true' : undefined,
    limit: 100,
  });
  const profiles = useProfiles();
  // Só para saber se a lixeira tem algo: com tudo excluído, a página ainda precisa do filtro.
  const trashed = useExecutions({ deleted: 'true', limit: 1 }, canSeeTrash);

  if (running.isPending || profiles.isPending) return <PageLoader />;
  if (running.error) return <ErrorNotice message={errorMessage(running.error)} />;

  const filteredProfile = profileId ? profiles.data?.find((p) => p.id === profileId) : undefined;
  const hasNothing =
    running.data.length === 0 &&
    !profileId &&
    !deferredSearch &&
    filter === 'all' &&
    history.data?.length === 0 &&
    !trashed.data?.length;
  // Na lixeira entram também os que estavam em andamento.
  const finished = trash
    ? (history.data ?? [])
    : (history.data ?? []).filter((e) => e.status !== 'in_progress');

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="title-large">Atendimentos</h1>
          <p className="mt-1 text-ink-2">Máquinas em andamento e histórico de entregas.</p>
        </div>
        <LinkButton
          to={profileId ? `/executions/new?profileId=${profileId}` : '/executions/new'}
          variant="primary"
          icon="plus"
        >
          Novo atendimento
        </LinkButton>
      </header>

      {profileId && (
        <div className="flex flex-wrap items-center gap-2 rounded-group bg-action-soft px-4 py-2.5 text-[14px]">
          <span className="flex-1">
            Mostrando só a empresa{' '}
            <span className="font-semibold">{filteredProfile?.name ?? 'selecionada'}</span>
          </span>
          {canManageProfiles && (
            <LinkButton to={`/profiles/${profileId}`} variant="plain" size="sm">
              Abrir perfil
            </LinkButton>
          )}
          <Button variant="plain" size="sm" icon="x" onClick={() => setParams({})}>
            Mostrar todas
          </Button>
        </div>
      )}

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
              canManageProfiles ? (
                <LinkButton to="/profiles/new" variant="primary" size="lg" icon="plus">
                  Adicionar perfil
                </LinkButton>
              ) : (
                <p className="text-[14px] text-ink-2">
                  Peça a um Técnico Pleno ou ao administrador para cadastrar o perfil.
                </p>
              )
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
                  trailing={<span className="text-[14px] tabular-nums">{e.percent}%</span>}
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
                    ...(canSeeTrash ? [{ value: 'trash' as const, label: 'Lixeira' }] : []),
                  ]}
                />
              </div>
            </div>

            {finished.length === 0 ? (
              <p className="rounded-group bg-surface px-4 py-8 text-center text-ink-2 shadow-float">
                {trash
                  ? 'A lixeira está vazia.'
                  : deferredSearch || filter !== 'all'
                    ? 'Nenhum atendimento encontrado com esses filtros.'
                    : profileId
                      ? 'Nenhum atendimento finalizado desta empresa.'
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
                    subtitle={[
                      e.deletedAt
                        ? `Na lixeira desde ${formatDateTime(e.deletedAt)}`
                        : formatDateTime(e.finishedAt),
                      assetLine(e),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    trailing={<Badge tone={statusTone[e.status]}>{statusLabel[e.status]}</Badge>}
                  />
                ))}
              </Group>
            )}
          </section>

          <CtaBand
            title="Mais uma máquina para conferir?"
            description="O atendimento usa a versão publicada do perfil e fica salvo no histórico."
            actions={
              <LinkButton to="/executions/new" variant="primary" icon="plus">
                Novo atendimento
              </LinkButton>
            }
            links={[
              { label: 'Painel', to: '/' },
              ...(canManageProfiles ? [{ label: 'Perfis das empresas', to: '/profiles' }] : []),
              { label: 'Comandos PowerShell e CMD', to: '/commands' },
            ]}
          />
        </>
      )}
    </div>
  );
}
