import type { ExecutionDto } from '@benchcheck/contracts';
import { useState } from 'react';
import { errorMessage } from '../../../shared/lib/api';
import { plural } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { ErrorNotice } from '../../../shared/ui/Feedback';
import { TextArea, Toggle } from '../../../shared/ui/Field';
import { Icon } from '../../../shared/ui/Icon';
import { Dialog } from '../../../shared/ui/Overlay';

export function CompleteDialog({
  open,
  execution,
  titleOf,
  onClose,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  execution: ExecutionDto;
  titleOf: (id: string) => string;
  onClose: () => void;
  onConfirm: (input: { acknowledgePending: boolean; closingNote: string }) => void;
  pending: boolean;
  error: unknown;
}) {
  const [acknowledge, setAcknowledge] = useState(false);
  const [closingNote, setClosingNote] = useState('');
  const p = execution.progress;
  const blocking = [...new Set([...p.pendingCriticalItemIds, ...p.openGateItemIds])];
  const others = p.pendingItemIds.filter((id) => !blocking.includes(id));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title={p.canComplete ? 'Concluir atendimento' : 'Ainda não dá para concluir'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {p.canComplete ? 'Voltar' : 'Voltar ao checklist'}
          </Button>
          {p.canComplete && (
            <Button
              variant="primary"
              disabled={p.requiresAcknowledgement && !acknowledge}
              loading={pending}
              onClick={() => onConfirm({ acknowledgePending: acknowledge, closingNote })}
            >
              Concluir atendimento
            </Button>
          )}
        </>
      }
    >
      {!p.canComplete ? (
        <>
          <p className="mb-3 text-[14px] text-ink-2">
            {plural(
              blocking.length,
              'item crítico ou bloqueante precisa',
              'itens críticos ou bloqueantes precisam',
            )}{' '}
            ser resolvido{blocking.length === 1 ? '' : 's'} antes da entrega:
          </p>
          <PendingList ids={blocking} titleOf={titleOf} critical onNavigate={onClose} />
        </>
      ) : (
        <div className="space-y-4">
          {p.requiresAcknowledgement ? (
            <>
              <p className="text-[14px] text-ink-2">
                {plural(others.length, 'item continua pendente', 'itens continuam pendentes')}. Eles
                vão aparecer como pendências no relatório.
              </p>
              <PendingList ids={others} titleOf={titleOf} onNavigate={onClose} />
              <div className="rounded-control bg-fill px-4 py-3">
                <Toggle
                  checked={acknowledge}
                  onChange={setAcknowledge}
                  label="Concluir mesmo com pendências"
                />
              </div>
            </>
          ) : (
            <p className="flex items-center gap-2 text-[14px] text-done">
              <Icon name="check" size={18} strokeWidth={2.4} /> Todos os itens foram conferidos.
            </p>
          )}
          <TextArea
            label="Observação de entrega (opcional)"
            placeholder="Ex.: entregue ao usuário, senha temporária informada pessoalmente."
            value={closingNote}
            onChange={(e) => setClosingNote(e.target.value)}
            className="min-h-20"
          />
          {error ? <ErrorNotice message={errorMessage(error)} /> : null}
        </div>
      )}
    </Dialog>
  );
}

function PendingList({
  ids,
  titleOf,
  critical,
  onNavigate,
}: {
  ids: string[];
  titleOf: (id: string) => string;
  critical?: boolean;
  onNavigate: () => void;
}) {
  return (
    <ul className="max-h-56 overflow-y-auto rounded-control bg-fill py-1">
      {ids.map((id) => (
        <li key={id}>
          <a
            href={`#item-${id}`}
            onClick={onNavigate}
            className="flex items-center gap-2 px-3.5 py-2 text-[14px] hover:bg-fill-strong"
          >
            <Icon
              name={critical ? 'alert' : 'chevronRight'}
              size={15}
              className={critical ? 'text-critical' : 'text-ink-3'}
            />
            <span className="truncate">{titleOf(id)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function AbortDialog({
  open,
  onClose,
  onConfirm,
  pending,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  pending: boolean;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cancelar atendimento"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant="destructive"
            className="bg-critical-soft"
            disabled={!reason.trim()}
            loading={pending}
            onClick={() => onConfirm(reason.trim())}
          >
            Cancelar atendimento
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[14px] text-ink-2">
        O atendimento fica no histórico como cancelado e não pode mais ser alterado.
      </p>
      <TextArea
        label="Motivo"
        placeholder="Ex.: disco com defeito, máquina enviada para garantia"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="min-h-20"
      />
    </Dialog>
  );
}
