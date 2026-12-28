import {
  assertAttachmentFits,
  assertReportCanBeEmailed,
  normalizeRecipients,
  normalizeReportMessage,
  reportEmailSubject,
  reportFileName,
  DomainError,
  type ExecutionLog,
} from '../../domain';
import type { Actor } from '../auth/Actor';
import type { AuditLog, Clock, ExecutionRepository, MailSender, ReportPdfRenderer } from '../ports';
import { loadExecution } from './ExecutionUseCases';

interface Deps {
  executions: ExecutionRepository;
  pdf: ReportPdfRenderer;
  mail: MailSender | null;
  clock: Clock;
  audit: AuditLog;
}

const STATUS_LABEL = { in_progress: 'Em andamento', completed: 'Concluído', aborted: 'Cancelado' };

/** Bytes das fotos do atendimento; a que sumiu do armazenamento fica de fora (o PDF avisa). */
async function loadPhotos(executions: ExecutionRepository, execution: ExecutionLog) {
  const photos = new Map<string, Uint8Array>();
  for (const evidence of execution.snapshotState.evidence) {
    const file = await executions.findEvidence(execution.id, evidence.id);
    if (file) photos.set(evidence.id, file.data);
  }
  return photos;
}

async function renderPdf(deps: Pick<Deps, 'executions' | 'pdf'>, execution: ExecutionLog) {
  const pdf = await deps.pdf.render(execution, await loadPhotos(deps.executions, execution));
  return { pdf, fileName: reportFileName(execution.snapshotState.asset.hostname) };
}

export class GetExecutionReportPdf {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'pdf'>) {}

  async execute(executionId: string, actor: Actor) {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    return renderPdf(this.deps, execution);
  }
}

/**
 * Envia o relatório em PDF, anexado, para até 5 endereços. Só atendimento finalizado.
 * Fica na auditoria quem enviou e para quem, nunca o conteúdo.
 */
export class EmailExecutionReport {
  constructor(private readonly deps: Deps) {}

  get enabled(): boolean {
    return this.deps.mail !== null;
  }

  async execute(
    executionId: string,
    input: { to: readonly string[]; message?: string },
    actor: Actor,
  ): Promise<string[]> {
    const mail = this.deps.mail;
    if (!mail)
      throw DomainError.rule(
        'Envio por e-mail desligado: configure RESEND_API_KEY e REPORT_EMAIL_FROM no servidor.',
      );
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const s = execution.snapshotState;
    assertReportCanBeEmailed(s.status, execution.isDeleted);
    const to = normalizeRecipients(input.to);
    const message = normalizeReportMessage(input.message);

    const { pdf, fileName } = await renderPdf(this.deps, execution);
    assertAttachmentFits(pdf.byteLength);

    const summary = [
      `Máquina: ${s.asset.hostname}`,
      `Empresa: ${s.snapshot.name} (perfil versão ${s.snapshot.version})`,
      `Status: ${STATUS_LABEL[s.status]}${s.completedWithPending ? ' com pendências' : ''}`,
      `Técnico: ${s.technician}`,
    ];
    const text = [
      ...(message ? [message, ''] : []),
      'Segue em anexo o relatório de formatação.',
      '',
      ...summary,
      '',
      `Enviado por ${actor.name} pelo Kintsugi.`,
    ].join('\n');

    try {
      await mail.send({
        to,
        subject: reportEmailSubject(s.asset.hostname, s.snapshot.name),
        text,
        replyTo: actor.email ?? undefined,
        attachments: [{ filename: fileName, content: pdf, contentType: 'application/pdf' }],
      });
    } catch (error) {
      // O serviço explica o motivo (ex.: domínio não verificado); a mensagem nunca traz a chave.
      throw DomainError.rule(
        `O relatório não foi enviado. ${error instanceof Error ? error.message : ''}`.trim(),
      );
    }
    await this.deps.audit.append(
      {
        actorId: actor.id,
        action: 'execution.report_emailed',
        targetType: 'execution',
        targetId: execution.id,
        detail: { to, bytes: pdf.byteLength },
      },
      this.deps.clock.now(),
    );
    return to;
  }
}
