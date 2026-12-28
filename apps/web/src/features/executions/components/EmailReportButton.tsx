import type { ExecutionDto } from '@benchcheck/contracts';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../../shared/lib/api';
import { plural } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { ErrorNotice } from '../../../shared/ui/Feedback';
import { TextArea } from '../../../shared/ui/Field';
import { Dialog } from '../../../shared/ui/Overlay';
import { useToast } from '../../../shared/ui/Toast';
import { useCurrentUser } from '../../session/api';
import { useEmailReport } from '../api';
import { canEmailReport, parseRecipients, recipientsProblem } from '../reportEmail';

/** Envia o relatório em PDF, anexado, para o cliente. Só aparece quando o servidor permite. */
export function EmailReportButton({ execution }: { execution: ExecutionDto }) {
  const me = useCurrentUser();
  const toast = useToast();
  const send = useEmailReport(execution.id);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');

  if (!canEmailReport(execution, me.data?.features.reportEmail ?? false)) return null;

  const recipients = parseRecipients(to);
  const problem = recipientsProblem(recipients);
  const close = () => {
    setOpen(false);
    send.reset();
  };
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (problem) return;
    send.mutate(
      { to: recipients, message: message.trim() || undefined },
      {
        onSuccess: ({ sentTo }) => {
          setOpen(false);
          setTo('');
          setMessage('');
          toast.show(`Relatório enviado para ${plural(sentTo.length, 'e-mail', 'e-mails')}`);
        },
      },
    );
  };

  return (
    <>
      <Button variant="secondary" size="sm" icon="mail" onClick={() => setOpen(true)}>
        Enviar por e-mail
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Enviar relatório por e-mail"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Voltar
            </Button>
            <Button
              variant="primary"
              icon="mail"
              disabled={!!problem}
              loading={send.isPending}
              onClick={() => submit()}
            >
              Enviar
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <p className="text-[14px] text-ink-2">
            O relatório de {execution.asset.hostname} vai em PDF, anexado. Quem receber pode
            responder direto para você.
          </p>
          <TextArea
            label="Para"
            placeholder="ti@cliente.com.br, gerente@cliente.com.br"
            hint="Até 5 e-mails, separados por vírgula ou linha."
            value={to}
            onChange={(e) => setTo(e.target.value)}
            error={to.trim() && problem ? problem : null}
            className="min-h-16"
            autoFocus
            spellCheck={false}
          />
          <TextArea
            label="Mensagem (opcional)"
            placeholder="Ex.: Segue o relatório da formatação. Qualquer dúvida, estou à disposição."
            value={message}
            maxLength={1000}
            onChange={(e) => setMessage(e.target.value)}
            className="min-h-20"
          />
          {send.error && <ErrorNotice message={errorMessage(send.error)} />}
          <button type="submit" hidden />
        </form>
      </Dialog>
    </>
  );
}
