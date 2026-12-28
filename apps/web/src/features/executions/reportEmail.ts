import { MAX_REPORT_RECIPIENTS } from '@benchcheck/contracts';

/**
 * Lê os destinatários digitados: separados por vírgula, ponto e vírgula, espaço ou linha.
 * Tira repetidos (sem diferenciar maiúsculas). A validação final é do servidor.
 */
export function parseRecipients(text: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const email = part.trim();
    if (!email || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    list.push(email);
  }
  return list;
}

/** Aviso antes de enviar: nada, ou o motivo de o botão ficar desligado. */
export function recipientsProblem(list: readonly string[]): string | null {
  if (list.length === 0) return 'Informe ao menos um e-mail.';
  if (list.length > MAX_REPORT_RECIPIENTS)
    return `Envie para no máximo ${MAX_REPORT_RECIPIENTS} e-mails por vez.`;
  const invalid = list.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return invalid ? `E-mail inválido: ${invalid}` : null;
}

/** O envio só aparece para atendimento finalizado, fora da lixeira, com o serviço configurado. */
export const canEmailReport = (
  execution: { status: string; deletedAt: string | null },
  enabled: boolean,
) => enabled && execution.status !== 'in_progress' && execution.deletedAt === null;
