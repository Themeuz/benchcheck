import type { ExecutionDto } from '@benchcheck/contracts';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, errorMessage } from '../../../shared/lib/api';
import { Button } from '../../../shared/ui/Button';
import { TextField } from '../../../shared/ui/Field';
import { ErrorNotice } from '../../../shared/ui/Feedback';
import { Dialog } from '../../../shared/ui/Overlay';
import { useToast } from '../../../shared/ui/Toast';
import { useCan } from '../../session/api';
import { useDuplicateExecution } from '../api';
import { canDuplicate, duplicateDefaults } from '../duplicate';

/**
 * Abre um atendimento novo para outra máquina, com o mesmo perfil (versão mais recente) e as
 * respostas das decisões. Nada além disso é copiado.
 */
export function DuplicateExecutionButton({ execution }: { execution: ExecutionDto }) {
  const allowed = useCan('executions:run');
  const toast = useToast();
  const navigate = useNavigate();
  const duplicate = useDuplicateExecution(execution.id);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => duplicateDefaults(execution.asset));

  if (!allowed || execution.deletedAt !== null) return null;

  const hostnameError =
    duplicate.error instanceof ApiError
      ? (duplicate.error.issues.find((i) => i.path.endsWith('hostname'))?.message ?? null)
      : null;
  const close = () => {
    setOpen(false);
    duplicate.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canDuplicate(form)) return;
    duplicate.mutate(
      {
        hostname: form.hostname,
        assetTag: form.assetTag,
        serialNumber: form.serialNumber,
        model: form.model,
      },
      {
        onSuccess: (created) => {
          setOpen(false);
          toast.show('Atendimento duplicado');
          navigate(`/executions/${created.id}`);
        },
      },
    );
  };
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon="copy"
        onClick={() => {
          setForm(duplicateDefaults(execution.asset));
          setOpen(true);
        }}
      >
        Duplicar atendimento
      </Button>

      <Dialog
        open={open}
        onClose={close}
        title="Duplicar atendimento"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Voltar
            </Button>
            <Button
              variant="primary"
              disabled={!canDuplicate(form)}
              loading={duplicate.isPending}
              onClick={submit}
            >
              Iniciar checklist
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <p className="text-[14px] text-ink-2">
            Abre um atendimento novo de {execution.profileName}, na versão mais recente do perfil,
            com as mesmas respostas das decisões. Itens marcados, valores, notas e fotos não são
            copiados.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Hostname"
              required
              placeholder="EX-NB-0042"
              value={form.hostname}
              onChange={(e) => setForm((f) => ({ ...f, hostname: e.target.value.toUpperCase() }))}
              error={hostnameError}
              containerClassName="sm:col-span-2"
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
            <TextField
              label="Patrimônio"
              placeholder="Opcional"
              value={form.assetTag}
              onChange={set('assetTag')}
            />
            <TextField
              label="Número de série"
              placeholder="Opcional"
              value={form.serialNumber}
              onChange={set('serialNumber')}
            />
            <TextField
              label="Modelo"
              value={form.model}
              onChange={set('model')}
              containerClassName="sm:col-span-2"
            />
          </div>
          {duplicate.error && !hostnameError && (
            <ErrorNotice message={errorMessage(duplicate.error)} />
          )}
          <button type="submit" hidden />
        </form>
      </Dialog>
    </>
  );
}
