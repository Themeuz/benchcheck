import { describe, expect, it, vi } from 'vitest';
import { ResendMailSender } from '../../src/infrastructure/mail/ResendMailSender';

const KEY = 're_chave_de_teste_123';
const message = {
  to: ['ti@cliente.com.br'],
  subject: 'Relatório de formatação: NB-010 (Empresa X)',
  text: 'Segue em anexo.',
  replyTo: 'ana@hinfoluz.com.br',
  attachments: [
    {
      filename: 'relatorio-NB-010.pdf',
      content: Buffer.from('%PDF-1.7'),
      contentType: 'application/pdf',
    },
  ],
};

describe('envio pelo Resend', () => {
  it('chama a API com a chave no cabeçalho e o PDF em base64', async () => {
    const fetchFn = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }));
    await new ResendMailSender(KEY, 'Kintsugi <relatorios@hinfoluz.com.br>', fetchFn).send(message);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      from: 'Kintsugi <relatorios@hinfoluz.com.br>',
      to: ['ti@cliente.com.br'],
      subject: message.subject,
      text: 'Segue em anexo.',
      reply_to: 'ana@hinfoluz.com.br',
      attachments: [
        {
          filename: 'relatorio-NB-010.pdf',
          content: Buffer.from('%PDF-1.7').toString('base64'),
          content_type: 'application/pdf',
        },
      ],
    });
    expect(init.body).not.toContain(KEY);
  });

  it('recusa do serviço vira erro com o motivo, sem a chave', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ name: 'validation_error', message: 'The domain is not verified.' }),
          {
            status: 403,
          },
        ),
    );
    const error = await new ResendMailSender(KEY, 'a@b.com', fetchFn)
      .send(message)
      .catch((e: Error) => e);
    expect((error as Error).message).toBe(
      'O serviço de e-mail recusou o envio (HTTP 403): The domain is not verified.',
    );
    expect((error as Error).message).not.toContain(KEY);
  });

  it('falha de rede vira mensagem genérica', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError(`fetch failed ${KEY}`);
    });
    await expect(new ResendMailSender(KEY, 'a@b.com', fetchFn).send(message)).rejects.toThrow(
      /^Não foi possível falar com o serviço de e-mail/,
    );
  });
});
