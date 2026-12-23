import type { ExecutionDto } from '@benchcheck/contracts';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../../shared/lib/api';
import { formatDateTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { TextArea } from '../../../shared/ui/Field';
import { Icon } from '../../../shared/ui/Icon';
import { Dialog } from '../../../shared/ui/Overlay';
import { useToast } from '../../../shared/ui/Toast';
import { useCan } from '../../session/api';
import { useDeleteExecution, useReopenExecution, useRestoreExecution } from '../api';

/**
 * Ações do Técnico Pleno e do Administrador sobre o atendimento: lixeira e reabertura.
 * Para quem não tem a permissão, nada aparece (o servidor recusa de qualquer forma).
 */
export function ExecutionAdminActions({ execution }: { execution: ExecutionDto }) {
  const canDelete = useCan('executions:delete');
  const canReopen = useCan('executions:reopen');
  const toast = useToast();
  const navigate = useNavigate();
  const remove = useDeleteExecution(execution.id);
  const restore = useRestoreExecution(execution.id);
  const reopen = useReopenExecution(execution.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState('');

  const deleted = execution.deletedAt !== null;
  const finished = execution.status !== 'in_progress';
  const showReopen = canReopen && finished && !deleted;
  const showDelete = canDelete && !deleted;
  if (!(deleted && canDelete) && !showReopen && !showDelete) return null;

  return (
    <>
      {deleted && (
        <div className="flex flex-col gap-3 rounded-group bg-important-soft p-4 sm:flex-row sm:items-center">
          <Icon name="trash" size={20} className="text-important" />
          <p className="flex-1 text-[14px]">
            <span className="font-medium">
              Na lixeira desde {formatDateTime(execution.deletedAt)}.
            </span>{' '}
            <span className="text-ink-2">
              Não aparece nas listas nem no painel e não pode ser alterado.
            </span>
          </p>
          <Button
            variant="primary"
            loading={restore.isPending}
            onClick={() =>
              restore.mutate(undefined, {
                onSuccess: () => toast.show('Atendimento restaurado'),
                onError: (e) => toast.show(errorMessage(e), 'error'),
              })
            }
          >
            Restaurar
          </Button>
        </div>
      )}

      {(showReopen || showDelete) && (
        <div className="flex flex-wrap gap-2">
          {showReopen && (
            <Button variant="secondary" size="sm" icon="play" onClick={() => setReopenOpen(true)}>
              Reabrir atendimento
            </Button>
          )}
          {showDelete && (
            <Button
              variant="destructive"
              size="sm"
              icon="trash"
              onClick={() => setConfirmDelete(true)}
            >
              Mover para a lixeira
            </Button>
          )}
        </div>
      )}

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Mover para a lixeira?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              className="bg-critical-soft"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.show('Atendimento movido para a lixeira');
                    navigate('/executions');
                  },
                  onError: (e) => toast.show(errorMessage(e), 'error'),
                })
              }
            >
              Mover para a lixeira
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-2">
          O atendimento sai das listas e do painel, mas nada é apagado: dá para restaurar pelo
          filtro Lixeira, em Atendimentos.
        </p>
      </Dialog>

      <Dialog
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        title="Reabrir atendimento"
        footer={
          <>
            <Button variant="ghost" onClick={() => setReopenOpen(false)}>
              Voltar
            </Button>
            <Button
              variant="primary"
              disabled={!reason.trim()}
              loading={reopen.isPending}
              onClick={() =>
                reopen.mutate(reason.trim(), {
                  onSuccess: () => {
                    setReopenOpen(false);
                    setReason('');
                    toast.show('Atendimento reaberto');
                  },
                  onError: (e) => toast.show(errorMessage(e), 'error'),
                })
              }
            >
              Reabrir
            </Button>
          </>
        }
      >
        <p className="mb-4 text-[14px] text-ink-2">
          O atendimento volta a ficar em andamento. O motivo e{' '}
          {execution.status === 'completed' ? 'a conclusão anterior' : 'o cancelamento anterior'}{' '}
          ficam no histórico.
        </p>
        <TextArea
          label="Motivo"
          placeholder="Ex.: faltou instalar a VPN, cancelado por engano"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="min-h-20"
        />
      </Dialog>
    </>
  );
}
