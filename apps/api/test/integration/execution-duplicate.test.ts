import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, nextIp, sampleDocument, signIn, type TestApp } from './helpers';

let t: TestApp;
let jr: { cookie: string; id: string };
let pleno: { cookie: string; id: string };
let profileId: string;
let sourceId: string;

const call = (cookie: string, method: string, url: string, payload?: unknown) =>
  t.app.inject({
    method: method as 'GET',
    url,
    headers: { cookie },
    remoteAddress: nextIp(),
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

const duplicate = (cookie: string, id: string, asset: object = { hostname: 'NB-011' }) =>
  call(cookie, 'POST', `/api/executions/${id}/duplicate`, { asset });

beforeEach(async () => {
  t = await createTestApp();
  jr = await signIn(t, { email: 'ana@hinfoluz.com.br', name: 'Ana Jr', role: 'junior' });
  pleno = await signIn(t, { email: 'caio@hinfoluz.com.br', name: 'Caio Pleno', role: 'pleno' });

  const profile = (await call(pleno.cookie, 'POST', '/api/profiles', sampleDocument())).json();
  profileId = profile.id;
  await call(pleno.cookie, 'POST', `/api/profiles/${profileId}/publish`);
  const started = await call(jr.cookie, 'POST', '/api/executions', {
    profileId,
    asset: { hostname: 'NB-010', assetTag: 'PAT-10', serialNumber: 'SN-10', model: 'Dell 5420' },
  });
  sourceId = started.json().id;
  await call(jr.cookie, 'PATCH', `/api/executions/${sourceId}/items/license`, {
    action: 'answer',
    optionId: 'no',
  });
  await call(jr.cookie, 'PATCH', `/api/executions/${sourceId}/items/install-home`, {
    action: 'check',
    checked: true,
  });
  await call(jr.cookie, 'POST', `/api/executions/${sourceId}/notes`, { text: 'Disco trocado' });
});
afterEach(() => t.close());

describe('duplicar atendimento', () => {
  it('cria um atendimento novo com as respostas das decisões e sem o resto', async () => {
    const res = await duplicate(jr.cookie, sourceId, {
      hostname: ' NB-011 ',
      assetTag: 'PAT-11',
      model: 'Dell 5420',
    });
    expect(res.statusCode).toBe(201);
    const copy = res.json();

    expect(copy.id).not.toBe(sourceId);
    expect(copy.status).toBe('in_progress');
    expect(copy.technician).toBe('Ana Jr');
    expect(copy.profileId).toBe(profileId);
    expect(copy.asset).toMatchObject({
      hostname: 'NB-011',
      assetTag: 'PAT-11',
      serialNumber: null,
      model: 'Dell 5420',
    });

    const license = copy.items['license'];
    const home = copy.items['install-home'];
    expect(license.answerOptionId).toBe('no');
    expect(home.visible).toBe(true);
    expect(home.checked).toBe(false);
    expect(copy.notes).toEqual([]);
    expect(copy.events.map((e: { type: string }) => e.type)).toEqual(['started', 'answered']);
    expect(copy.events[0].detail).toContain('duplicado de NB-010');
  });

  it('não altera o atendimento de origem', async () => {
    const before = (await call(jr.cookie, 'GET', `/api/executions/${sourceId}`)).json();
    await duplicate(jr.cookie, sourceId);
    const after = (await call(jr.cookie, 'GET', `/api/executions/${sourceId}`)).json();
    expect(after).toEqual(before);
  });

  it('usa a versão mais recente publicada do perfil', async () => {
    const doc = sampleDocument();
    await call(pleno.cookie, 'PUT', `/api/profiles/${profileId}`, { ...doc, name: 'Empresa X 2' });
    await call(pleno.cookie, 'POST', `/api/profiles/${profileId}/publish`);

    const copy = (await duplicate(jr.cookie, sourceId)).json();
    expect(copy.profileVersion).toBe(2);
    expect(copy.items['license'].answerOptionId).toBe('no');
    // o original continua na versão em que foi aberto
    expect(
      (await call(jr.cookie, 'GET', `/api/executions/${sourceId}`)).json().profileVersion,
    ).toBe(1);
  });

  it('exige hostname e recusa campos desconhecidos', async () => {
    expect((await duplicate(jr.cookie, sourceId, { hostname: '  ' })).statusCode).toBe(400);
    expect((await duplicate(jr.cookie, sourceId, {})).statusCode).toBe(400);
    const extra = await call(jr.cookie, 'POST', `/api/executions/${sourceId}/duplicate`, {
      asset: { hostname: 'NB-011' },
      profileId: 'outro',
    });
    expect(extra.statusCode).toBe(400);
  });

  it('recusa origem inexistente e perfil arquivado', async () => {
    expect((await duplicate(jr.cookie, 'nao-existe')).statusCode).toBe(404);
    await call(pleno.cookie, 'POST', `/api/profiles/${profileId}/archive`, { archived: true });
    const res = await duplicate(jr.cookie, sourceId);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/arquivado/);
  });

  it('atendimento na lixeira: some para o Jr e o pleno precisa restaurar antes', async () => {
    await call(pleno.cookie, 'DELETE', `/api/executions/${sourceId}`);
    expect((await duplicate(jr.cookie, sourceId)).statusCode).toBe(404);
    const res = await duplicate(pleno.cookie, sourceId);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/Restaure/);
  });

  it('exige login', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${sourceId}/duplicate`,
      payload: { asset: { hostname: 'NB-011' } },
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(401);
  });
});
