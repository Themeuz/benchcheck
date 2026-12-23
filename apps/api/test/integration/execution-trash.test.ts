import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, executionEvents } from '../../src/infrastructure/persistence/schema';
import { createTestApp, nextIp, sampleDocument, signIn, type TestApp } from './helpers';

let t: TestApp;
let jr: { cookie: string; id: string };
let pleno: { cookie: string; id: string };
let executionId: string;

const call = (cookie: string, method: string, url: string, payload?: unknown) =>
  t.app.inject({
    method: method as 'GET',
    url,
    headers: { cookie },
    remoteAddress: nextIp(),
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

beforeEach(async () => {
  t = await createTestApp();
  jr = await signIn(t, { email: 'ana@hinfoluz.com.br', name: 'Ana Jr', role: 'junior' });
  pleno = await signIn(t, { email: 'caio@hinfoluz.com.br', name: 'Caio Pleno', role: 'pleno' });

  const profile = (await call(pleno.cookie, 'POST', '/api/profiles', sampleDocument())).json();
  await call(pleno.cookie, 'POST', `/api/profiles/${profile.id}/publish`);
  const started = await call(jr.cookie, 'POST', '/api/executions', {
    profileId: profile.id,
    asset: { hostname: 'NB-010' },
  });
  expect(started.statusCode).toBe(201);
  executionId = started.json().id;
});
afterEach(() => t.close());

describe('autor do atendimento', () => {
  it('o técnico é a conta logada, e cada evento guarda quem agiu', async () => {
    const res = await call(jr.cookie, 'GET', `/api/executions/${executionId}`);
    expect(res.json().technician).toBe('Ana Jr');

    await call(pleno.cookie, 'POST', `/api/executions/${executionId}/notes`, {
      text: 'Conferido pelo pleno',
    });
    const events = await t.db
      .select()
      .from(executionEvents)
      .where(eq(executionEvents.executionId, executionId))
      .all();
    expect(events.map((e) => [e.type, e.actorId])).toEqual([
      ['started', jr.id],
      ['note_added', pleno.id],
    ]);
  });
});

describe('lixeira', () => {
  it('o pleno exclui; o atendimento some para o Jr, sem apagar nada, e volta ao restaurar', async () => {
    expect((await call(jr.cookie, 'DELETE', `/api/executions/${executionId}`)).statusCode).toBe(
      403,
    );
    expect((await call(pleno.cookie, 'DELETE', `/api/executions/${executionId}`)).statusCode).toBe(
      204,
    );

    // Para o Jr, não existe mais.
    expect((await call(jr.cookie, 'GET', `/api/executions/${executionId}`)).statusCode).toBe(404);
    expect((await call(jr.cookie, 'GET', '/api/executions')).json()).toEqual([]);
    expect((await call(jr.cookie, 'GET', '/api/executions?deleted=true')).statusCode).toBe(403);
    const dashboard = (await call(pleno.cookie, 'GET', '/api/dashboard')).json();
    expect(JSON.stringify(dashboard)).not.toContain('NB-010');

    // O pleno vê na lixeira, com a data da exclusão.
    const trash = (await call(pleno.cookie, 'GET', '/api/executions?deleted=true')).json();
    expect(trash).toHaveLength(1);
    expect(trash[0].deletedAt).not.toBeNull();
    const detail = await call(pleno.cookie, 'GET', `/api/executions/${executionId}`);
    expect(detail.json().deletedAt).not.toBeNull();

    // Na lixeira, nada muda.
    const note = await call(pleno.cookie, 'POST', `/api/executions/${executionId}/notes`, {
      text: 'x',
    });
    expect(note.statusCode).toBe(422);

    const restored = await call(pleno.cookie, 'POST', `/api/executions/${executionId}/restore`);
    expect(restored.statusCode).toBe(200);
    expect(restored.json().deletedAt).toBeNull();
    expect((await call(jr.cookie, 'GET', '/api/executions')).json()).toHaveLength(1);

    const audit = await t.db.select().from(auditLog).all();
    expect(
      audit.filter((a) => a.targetId === executionId).map((a) => [a.action, a.actorId]),
    ).toEqual([
      ['execution.deleted', pleno.id],
      ['execution.restored', pleno.id],
    ]);
  });
});

describe('reabertura', () => {
  it('só o pleno reabre, com motivo, e o cancelamento continua no histórico', async () => {
    await call(jr.cookie, 'POST', `/api/executions/${executionId}/abort`, { reason: 'Engano' });

    expect(
      (await call(jr.cookie, 'POST', `/api/executions/${executionId}/reopen`, { reason: 'x' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call(pleno.cookie, 'POST', `/api/executions/${executionId}/reopen`, {})).statusCode,
    ).toBe(400);

    const res = await call(pleno.cookie, 'POST', `/api/executions/${executionId}/reopen`, {
      reason: 'Cancelado por engano',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'in_progress',
      finishedAt: null,
      abortReason: null,
    });
    expect(res.json().events.map((e: { type: string }) => e.type)).toEqual([
      'started',
      'aborted',
      'reopened',
    ]);

    const audit = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'execution.reopened'))
      .all();
    expect(audit[0]).toMatchObject({ actorId: pleno.id, detail: '{"previousStatus":"aborted"}' });

    // Reaberto, o Jr volta a trabalhar nele.
    const note = await call(jr.cookie, 'POST', `/api/executions/${executionId}/notes`, {
      text: 'Retomado',
    });
    expect(note.statusCode).toBe(201);
  });
});
