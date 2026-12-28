import { DomainError, type ValidationIssue } from '../shared/DomainError';
import type { ExecutionStatus } from '../execution/types';

/** Destinatários por envio: o bastante para o cliente e a equipe, pouco para virar disparo em massa. */
export const MAX_REPORT_RECIPIENTS = 5;
export const MAX_REPORT_MESSAGE_LENGTH = 1000;
/** Muitos servidores de e-mail recusam anexos maiores; acima disto, o caminho é baixar o PDF. */
export const MAX_REPORT_ATTACHMENT_BYTES = 15 * 1024 * 1024;

const MAX_EMAIL_LENGTH = 254;
/** Endereço simples: sem espaços, sem nome entre <>, um @ e domínio com ponto. */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:".]+(\.[^\s@<>()[\]\\,;:".]+)+$/;

/** Só atendimento finalizado (concluído ou cancelado) e fora da lixeira vai para o cliente. */
export function assertReportCanBeEmailed(status: ExecutionStatus, deleted: boolean): void {
  if (deleted) throw DomainError.rule('Restaure o atendimento antes de enviar o relatório.');
  if (status === 'in_progress')
    throw DomainError.rule('Conclua ou cancele o atendimento antes de enviar o relatório.');
}

/** Limpa, põe em minúsculas e tira repetidos. Recusa lista vazia, longa demais ou endereço inválido. */
export function normalizeRecipients(list: readonly string[]): string[] {
  const recipients = [...new Set(list.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (recipients.length === 0)
    throw DomainError.validation([{ path: 'to', message: 'Informe ao menos um e-mail.' }]);
  if (recipients.length > MAX_REPORT_RECIPIENTS)
    throw DomainError.validation([
      { path: 'to', message: `Envie para no máximo ${MAX_REPORT_RECIPIENTS} e-mails por vez.` },
    ]);
  const issues: ValidationIssue[] = recipients
    .filter((e) => e.length > MAX_EMAIL_LENGTH || !EMAIL.test(e))
    .map((e) => ({ path: 'to', message: `E-mail inválido: ${e.slice(0, 80)}` }));
  if (issues.length > 0) throw DomainError.validation(issues);
  return recipients;
}

/** Mensagem opcional do técnico: sem caracteres de controle (exceto quebra de linha) e com limite. */
export function normalizeReportMessage(text: string | null | undefined): string {
  // eslint-disable-next-line no-control-regex
  const clean = (text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim();
  if (clean.length > MAX_REPORT_MESSAGE_LENGTH)
    throw DomainError.validation([
      { path: 'message', message: `A mensagem passa de ${MAX_REPORT_MESSAGE_LENGTH} caracteres.` },
    ]);
  return clean;
}

export function assertAttachmentFits(bytes: number): void {
  if (bytes > MAX_REPORT_ATTACHMENT_BYTES)
    throw DomainError.rule(
      'O PDF passou de 15 MB, grande demais para e-mail. Baixe o PDF e envie por outro meio.',
    );
}

/** Nome do arquivo a partir do hostname: só letras, números, ponto, hífen e sublinhado. */
export function reportFileName(hostname: string): string {
  const slug = hostname
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `relatorio-${slug || 'atendimento'}.pdf`;
}

export function reportEmailSubject(hostname: string, profileName: string): string {
  // Assunto numa linha só: nada de quebra que vire cabeçalho extra.
  return `Relatório de formatação: ${hostname} (${profileName})`.replace(/[\r\n]+/g, ' ');
}
