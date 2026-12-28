import type {
  ChecklistItemDto,
  ExecutionDto,
  UpdateExecutionItemInput,
} from '@benchcheck/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { formatDateTime, formatRelative, plural } from '../../shared/lib/format';
import { renderPlain } from '../../shared/lib/richText';
import { Button, LinkButton } from '../../shared/ui/Button';
import { Breadcrumbs } from '../../shared/ui/Breadcrumbs';
import { Badge, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Group } from '../../shared/ui/Group';
import { Icon } from '../../shared/ui/Icon';
import { ProgressRing } from '../../shared/ui/ProgressRing';
import { useToast } from '../../shared/ui/Toast';
import { VariableChip } from '../../shared/ui/VariableChip';
import {
  revealExecutionSecret,
  useAbortExecution,
  useAddEvidence,
  useAddNote,
  useCompleteExecution,
  useExecution,
  useRemoveEvidence,
  useUpdateItem,
} from './api';
import { ChecklistItemRow } from './components/ChecklistItemRow';
import { DuplicateExecutionButton } from './components/DuplicateExecutionButton';
import { ExecutionAdminActions } from './components/ExecutionAdminActions';
import { AbortDialog, CompleteDialog } from './components/FinishDialogs';
import { NotesPanel } from './components/NotesPanel';
import { statusLabel, statusTone } from './status';
import { useCan } from '../session/api';

export function ExecutionRunPage() {
  const { id = '' } = useParams();
  const { data: execution, isPending, error } = useExecution(id);

  if (isPending) return <PageLoader />;
  if (error || !execution) return <ErrorNotice message={errorMessage(error)} />;
  return <Run execution={execution} />;
}

function Run({ execution }: { execution: ExecutionDto }) {
  const toast = useToast();
  const updateItem = useUpdateItem(execution.id);
  const addNote = useAddNote(execution.id);
  const addEvidence = useAddEvidence(execution.id);
  const removeEvidence = useRemoveEvidence(execution.id);
  const complete = useCompleteExecution(execution.id);
  const abort = useAbortExecution(execution.id);
  const canManageProfiles = useCan('profiles:manage');

  const [completeOpen, setCompleteOpen] = useState(false);
  const [abortOpen, setAbortOpen] = useState(false);
  const [noteItem, setNoteItem] = useState<string | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);

  // Na lixeira, nada muda até restaurar.
  const readOnly = execution.status !== 'in_progress' || execution.deletedAt !== null;
  const finished = execution.status !== 'in_progress';
  const { progress, snapshot } = execution;

  const itemsById = useMemo(() => {
    const map = new Map<string, ChecklistItemDto>();
    for (const c of snapshot.categories) for (const i of c.items) map.set(i.id, i);
    return map;
  }, [snapshot]);
  const variables = useMemo(
    () => new Map(snapshot.variables.map((v) => [v.key, v])),
    [snapshot.variables],
  );
  const titleOf = useCallback(
    (itemId: string) => renderPlain(itemsById.get(itemId)?.title ?? itemId, variables),
    [itemsById, variables],
  );
  const reveal = useCallback(
    (key: string) => revealExecutionSecret(execution.id, key),
    [execution.id],
  );
  const renderVariable = useCallback(
    (key: string) => (
      <VariableChip variableKey={key} variable={variables.get(key)} reveal={reveal} />
    ),
    [variables, reveal],
  );

  const send = (itemId: string, command: UpdateExecutionItemInput) =>
    updateItem.mutate(
      { itemId, command },
      { onError: (e) => toast.show(errorMessage(e), 'error') },
    );

  const pendingCount = progress.total - progress.resolved;
  const assetBits = [
    execution.asset.assetTag && { label: 'Patrimônio', value: execution.asset.assetTag },
    execution.asset.serialNumber && { label: 'Série', value: execution.asset.serialNumber },
    execution.asset.model && { label: 'Modelo', value: execution.asset.model },
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  return (
    <div className="grid grid-cols-1 gap-8 pb-16 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10 lg:pb-0">
      {/* --------------------------- checklist --------------------------- */}
      <div className="min-w-0 space-y-8 lg:order-1">
        <header>
          <Breadcrumbs
            items={[
              { label: 'Atendimentos', to: '/executions' },
              { label: execution.asset.hostname },
            ]}
          />
          <p className="mt-3 text-[14px] font-medium text-ink-2">
            {canManageProfiles ? (
              <Link
                to={`/profiles/${execution.profileId}`}
                className="hover:text-action hover:underline"
              >
                {execution.profileName}
              </Link>
            ) : (
              <span>{execution.profileName}</span>
            )}{' '}
            <span className="text-ink-3">versão {execution.profileVersion}</span>
            <span className="text-ink-3"> · </span>
            <Link
              to={`/executions?profileId=${execution.profileId}`}
              className="font-normal text-action hover:underline"
            >
              Outros atendimentos desta empresa
            </Link>
          </p>
          <h1 className="title-large mt-0.5 break-all">{execution.asset.hostname}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <Badge tone={statusTone[execution.status]}>{statusLabel[execution.status]}</Badge>
            {assetBits.map((b) => (
              <span key={b.label} className="text-[13px] text-ink-2">
                {b.label} <span className="font-medium text-ink">{b.value}</span>
              </span>
            ))}
          </div>
        </header>

        {finished && (
          <div className="flex flex-col gap-3 rounded-group bg-surface p-4 shadow-float sm:flex-row sm:items-center">
            <div className={execution.status === 'completed' ? 'text-done' : 'text-ink-2'}>
              <Icon
                name={execution.status === 'completed' ? 'check' : 'stop'}
                size={22}
                strokeWidth={2.2}
              />
            </div>
            <div className="flex-1 text-[14px]">
              <p className="font-medium">
                {execution.status === 'completed'
                  ? `Concluído em ${formatDateTime(execution.finishedAt)}${execution.completedWithPending ? ', com pendências' : ''}`
                  : `Cancelado em ${formatDateTime(execution.finishedAt)}`}
              </p>
              {(execution.closingNote || execution.abortReason) && (
                <p className="text-ink-2">{execution.closingNote || execution.abortReason}</p>
              )}
            </div>
            <LinkButton to={`/executions/${execution.id}/report`} variant="primary" icon="doc">
              Ver relatório
            </LinkButton>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <DuplicateExecutionButton execution={execution} />
        </div>

        <ExecutionAdminActions execution={execution} />

        {snapshot.categories.map((category) => {
          const visible = category.items.filter((i) => execution.items[i.id]?.visible);
          const rendered = category.items.filter(
            (i) => execution.items[i.id]?.visible || !!execution.items[i.id]?.evidence.length,
          );
          if (rendered.length === 0) return null;
          const actionable = visible.filter((i) => i.kind !== 'info');
          const done = actionable.filter((i) => execution.items[i.id]?.resolved).length;
          const complete = actionable.length > 0 && done === actionable.length;
          let lockedBy: string | null = null;

          return (
            <Group
              key={category.id}
              header={<span className="text-[14px] font-semibold text-ink">{category.title}</span>}
              aside={
                actionable.length > 0 && (
                  <span
                    className={`text-[13px] tabular-nums ${complete ? 'font-medium text-done' : 'text-ink-2'}`}
                  >
                    {complete ? 'Tudo conferido' : `${done} de ${actionable.length}`}
                  </span>
                )
              }
            >
              {rendered.map((item) => {
                const view = execution.items[item.id]!;
                const row = (
                  <ChecklistItemRow
                    key={item.id}
                    item={item}
                    view={view}
                    readOnly={readOnly || !view.visible}
                    canEditEvidence={!readOnly}
                    lockedBy={view.locked ? lockedBy : null}
                    renderVariable={renderVariable}
                    executionId={execution.id}
                    evidence={view.evidence}
                    evidencePending={addEvidence.isPending || removeEvidence.isPending}
                    onCommand={(command) => send(item.id, command)}
                    onAddEvidence={(file) =>
                      addEvidence.mutate(
                        { itemId: item.id, file },
                        {
                          onSuccess: () => toast.show('Evidência adicionada'),
                          onError: (e) => toast.show(errorMessage(e), 'error'),
                        },
                      )
                    }
                    onRemoveEvidence={(evidenceId) =>
                      removeEvidence.mutate(
                        { evidenceId },
                        {
                          onSuccess: () => toast.show('Evidência removida'),
                          onError: (e) => toast.show(errorMessage(e), 'error'),
                        },
                      )
                    }
                    onNote={() => {
                      setNoteItem(item.id);
                      notesRef.current?.focus();
                      notesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                  />
                );
                if (view.visible && item.isGate && !view.resolved && !lockedBy)
                  lockedBy = item.title;
                return row;
              })}
            </Group>
          );
        })}
      </div>

      {/* --------------------------- painel lateral --------------------------- */}
      <aside className="space-y-4 lg:sticky lg:top-8 lg:order-2 lg:self-start">
        <section className="flex items-center gap-5 rounded-group bg-surface p-5 shadow-float lg:flex-col lg:gap-4 lg:py-6">
          <ProgressRing
            percent={progress.percent}
            size={120}
            stroke={10}
            className="hidden lg:inline-flex"
          />
          <ProgressRing percent={progress.percent} size={88} stroke={9} className="lg:hidden" />
          <div className="flex-1 lg:text-center">
            <p className="headline">
              {pendingCount === 0
                ? 'Tudo conferido'
                : `${plural(pendingCount, 'pendência', 'pendências')}`}
            </p>
            <p className="footnote">
              {progress.resolved} de {progress.total} itens, iniciado{' '}
              {formatRelative(execution.startedAt)}
            </p>
            {progress.pendingCriticalItemIds.length > 0 && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-critical">
                <Icon name="alert" size={14} strokeWidth={2.2} />
                {plural(
                  progress.pendingCriticalItemIds.length,
                  'crítico pendente',
                  'críticos pendentes',
                )}
              </p>
            )}
          </div>
          {!readOnly && (
            <div className="hidden w-full flex-col gap-2 lg:flex">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                onClick={() => setCompleteOpen(true)}
              >
                Concluir atendimento
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="self-center"
                onClick={() => setAbortOpen(true)}
              >
                Cancelar atendimento
              </Button>
            </div>
          )}
        </section>

        {!readOnly && (
          <Button
            variant="destructive"
            size="sm"
            className="w-full lg:hidden"
            onClick={() => setAbortOpen(true)}
          >
            Cancelar atendimento
          </Button>
        )}

        <NotesPanel
          ref={notesRef}
          notes={execution.notes}
          readOnly={readOnly}
          titleOf={titleOf}
          attachTo={noteItem}
          onClearAttach={() => setNoteItem(null)}
          saving={addNote.isPending}
          onAdd={(text, itemId) =>
            addNote.mutateAsync({ text, itemId }).then(
              () => toast.show('Nota adicionada'),
              (e: unknown) => toast.show(errorMessage(e), 'error'),
            )
          }
        />
      </aside>

      {/* Barra fixa no celular/tablet: progresso sempre à vista. */}
      {!readOnly && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/85 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden">
          <div className="mx-auto flex max-w-[1120px] items-center gap-3">
            <ProgressRing percent={progress.percent} size={36} stroke={4} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold tabular-nums">{progress.percent}%</p>
              <p className="footnote truncate">
                {pendingCount === 0
                  ? 'Tudo conferido'
                  : plural(pendingCount, 'pendência', 'pendências')}
              </p>
            </div>
            <Button variant="primary" onClick={() => setCompleteOpen(true)}>
              Concluir
            </Button>
          </div>
        </div>
      )}

      <CompleteDialog
        open={completeOpen}
        execution={execution}
        titleOf={titleOf}
        onClose={() => setCompleteOpen(false)}
        pending={complete.isPending}
        error={complete.error}
        onConfirm={(input) =>
          complete.mutate(input, {
            onSuccess: () => {
              setCompleteOpen(false);
              toast.show('Atendimento concluído');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          })
        }
      />
      <AbortDialog
        open={abortOpen}
        onClose={() => setAbortOpen(false)}
        pending={abort.isPending}
        onConfirm={(reason) =>
          abort.mutate(reason, {
            onSuccess: () => {
              setAbortOpen(false);
              toast.show('Atendimento cancelado');
            },
            onError: (e) => toast.show(errorMessage(e), 'error'),
          })
        }
      />
    </div>
  );
}
