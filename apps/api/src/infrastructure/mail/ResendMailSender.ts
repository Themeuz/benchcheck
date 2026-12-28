import type { MailMessage, MailSender } from '../../application/ports';

const ENDPOINT = 'https://api.resend.com/emails';
const TIMEOUT_MS = 20_000;

/**
 * Envio pelo Resend (API HTTP, sem SDK). A chave vai só no cabeçalho Authorization e nunca
 * aparece em erros. O remetente (`from`) precisa ser de um domínio verificado no Resend.
 */
export class ResendMailSender implements MailSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: MailMessage): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchFn(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
          attachments: message.attachments.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content).toString('base64'),
            content_type: a.contentType,
          })),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new Error('Não foi possível falar com o serviço de e-mail. Tente de novo.');
    }
    if (!response.ok) {
      // O Resend explica o motivo (ex.: domínio não verificado); a chave nunca vem na resposta.
      let reason = '';
      try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body.message === 'string') reason = `: ${body.message.slice(0, 200)}`;
      } catch {
        // resposta sem JSON
      }
      throw new Error(`O serviço de e-mail recusou o envio (HTTP ${response.status})${reason}`);
    }
  }
}
