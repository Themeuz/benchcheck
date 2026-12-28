import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import type { MailMessage, MailSender } from '../../src/application/ports';
import { auditLog } from '../../src/infrastructure/persistence/schema';
import { pdfText } from '../pdfText';
import { createTestApp, nextIp, sampleDocument, signIn, type TestApp } from './helpers';

/** E-mail de mentira: guarda o que seria enviado, ou falha quando pedido. */
class FakeMail implements MailSender {
  sent: MailMessage[] = [];
  failWith: string | null = null;
  async send(message: MailMessage) {
    if (this.failWith) throw new Error(this.failWith);
    this.sent.push(message);
  }
}

let t: TestApp;
let mail: FakeMail;
let jr: { cookie: string; id: string };
let executionId: string;

const call = (method: string, url: string, payload?: unknown, ip = nextIp()) =>
  t.app.inject({
    method: method as 'GET',
    url,
    headers: { cookie: jr.cookie },
    remoteAddress: ip,
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
const send = (payload: unknown, ip?: string) =>
  call('POST', `/api/executions/${executionId}/report/email`, payload, ip);

async function setup(withMail: boolean) {
  mail = new FakeMail();
  t = await createTestApp({}, { localMode: false, ...(withMail ? { mail } : {}) });
  const pleno = await signIn(t, { email: 'caio@hinfoluz.com.br', name: 'Caio', role: 'pleno' });
  jr = await signIn(t, { email: 'ana@hinfoluz.com.br', name: 'Ana Jr', role: 'junior' });
  const asPleno = (method: string, url: string, payload?: unknown) =>
    t.app.inject({
      method: method as 'GET',
      url,
      headers: { cookie: pleno.cookie },
      remoteAddress: nextIp(),
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const profile = (await asPleno('POST', '/api/profiles', sampleDocument())).json();
  await asPleno('POST', `/api/profiles/${profile.id}/publish`);
  executionId = (
    await call('POST', '/api/executions', { profileId: profile.id, asset: { hostname: 'NB-010' } })
  ).json().id;
}
const finish = () =>
  call('POST', `/api/executions/${executionId}/abort`, { reason: 'Cliente desistiu' });

afterEach(() => t.close());

describe('relatório em PDF', () => {
  it('baixa o PDF de qualquer atendimento, sem segredos', async () => {
    await setup(false);
    const res = await call('GET', `/api/executions/${executionId}/report.pdf`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('attachment; filename="relatorio-NB-010.pdf"');
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    const text = pdfText(res.rawPayload);
    expect(text).toContain('NB-010');
    expect(text).not.toContain('S3nh@Forte!');
  });

  it('atendimento inexistente: 404', async () => {
    await setup(false);
    expect((await call('GET', '/api/executions/nao-existe/report.pdf')).statusCode).toBe(404);
  });
});

describe('envio do relatório por e-mail', () => {
  it('sem o serviço configurado: a tela não mostra o botão e a rota recusa', async () => {
    await setup(false);
    expect((await call('GET', '/api/me')).json().features).toEqual({ reportEmail: false });
    await finish();
    const res = await send({ to: ['ti@cliente.com.br'] });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/desligado/);
  });

  it('envia o PDF anexado, com resposta para quem enviou, e registra na auditoria', async () => {
    await setup(true);
    expect((await call('GET', '/api/me')).json().features).toEqual({ reportEmail: true });
    await finish();
    const res = await send({
      to: [' TI@Cliente.com.br ', 'ti@cliente.com.br', 'gerente@cliente.com.br'],
      message: 'Olá, segue o relatório.',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sentTo: ['ti@cliente.com.br', 'gerente@cliente.com.br'] });

    expect(mail.sent).toHaveLength(1);
    const sent = mail.sent[0]!;
    expect(sent.to).toEqual(['ti@cliente.com.br', 'gerente@cliente.com.br']);
    expect(sent.subject).toBe('Relatório de formatação: NB-010 (Empresa X)');
    expect(sent.replyTo).toBe('ana@hinfoluz.com.br');
    expect(sent.text).toContain('Olá, segue o relatório.');
    expect(sent.text).toContain('Status: Cancelado');
    expect(sent.text).toContain('Enviado por Ana Jr pelo Kintsugi.');
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0]!.filename).toBe('relatorio-NB-010.pdf');
    expect(Buffer.from(sent.attachments[0]!.content.subarray(0, 5)).toString()).toBe('%PDF-');

    const audit = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'execution.report_emailed'))
      .all();
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorId).toBe(jr.id);
    expect(audit[0]!.targetId).toBe(executionId);
    const detail = JSON.parse(audit[0]!.detail ?? '{}');
    expect(detail.to).toEqual(['ti@cliente.com.br', 'gerente@cliente.com.br']);
    expect(JSON.stringify(detail)).not.toContain('segue o relatório');
  });

  it('atendimento em andamento não pode ser enviado', async () => {
    await setup(true);
    const res = await send({ to: ['ti@cliente.com.br'] });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/Conclua ou cancele/);
    expect(mail.sent).toEqual([]);
  });

  it('destinatários: recusa vazio, mais de 5, inválido e campo desconhecido', async () => {
    await setup(true);
    await finish();
    expect((await send({ to: [] })).statusCode).toBe(400);
    expect(
      (await send({ to: ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${n}@x.com`) })).statusCode,
    ).toBe(400);
    expect((await send({ to: ['a@b.com\r\nBcc: x@y.com'] })).statusCode).toBe(400);
    expect((await send({ to: ['a@b.com'], cc: ['x@y.com'] })).statusCode).toBe(400);
    expect((await send({ to: ['a@b.com'], message: 'x'.repeat(1001) })).statusCode).toBe(400);
    expect(mail.sent).toEqual([]);
  });

  it('falha do serviço: mostra o motivo e não registra envio', async () => {
    await setup(true);
    await finish();
    mail.failWith = 'O serviço de e-mail recusou o envio (HTTP 403): The domain is not verified.';
    const res = await send({ to: ['ti@cliente.com.br'] });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toBe(
      'O relatório não foi enviado. O serviço de e-mail recusou o envio (HTTP 403): The domain is not verified.',
    );
    const audit = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'execution.report_emailed'))
      .all();
    expect(audit).toEqual([]);
  });

  it('no máximo 5 envios por minuto do mesmo endereço', async () => {
    await setup(true);
    await finish();
    const ip = '10.9.9.9';
    for (let i = 0; i < 5; i++)
      expect((await send({ to: ['ti@cliente.com.br'] }, ip)).statusCode).toBe(200);
    expect((await send({ to: ['ti@cliente.com.br'] }, ip)).statusCode).toBe(429);
    expect(mail.sent).toHaveLength(5);
  });

  it('exige login', async () => {
    await setup(true);
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${executionId}/report/email`,
      payload: { to: ['ti@cliente.com.br'] },
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(401);
  });
});
