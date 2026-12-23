import type { ExecutionDto, ProfileDto, ProfileSummaryDto } from '@benchcheck/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  executionEvidence,
  profileVariables,
  profileVersions,
} from '../../src/infrastructure/persistence/schema';
import { createTestApp, sampleDocument, type TestApp } from './helpers';

let t: TestApp;

beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

async function createPublishedProfile(): Promise<ProfileDto> {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/profiles',
    payload: sampleDocument(),
  });
  expect(created.statusCode).toBe(201);
  const profile = created.json<ProfileDto>();
  const published = await t.app.inject({
    method: 'POST',
    url: `/api/profiles/${profile.id}/publish`,
  });
  expect(published.statusCode).toBe(200);
  return published.json<ProfileDto>();
}

async function startExecution(profileId: string): Promise<ExecutionDto> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/executions',
    payload: { profileId, asset: { hostname: 'NB-0042', assetTag: 'PAT-42' } },
  });
  expect(res.statusCode).toBe(201);
  return res.json<ExecutionDto>();
}

const patchItem = (executionId: string, itemId: string, payload: object) =>
  t.app.inject({ method: 'PATCH', url: `/api/executions/${executionId}/items/${itemId}`, payload });

describe('Perfis', () => {
  it('cria, lista, edita e publica com versionamento', async () => {
    const profile = await createPublishedProfile();
    expect(profile.version).toBe(1);
    expect(profile.hasUnpublishedChanges).toBe(false);

    const list = (await t.app.inject({ method: 'GET', url: '/api/profiles' })).json<
      ProfileSummaryDto[]
    >();
    expect(list).toHaveLength(1);
    expect(list[0]!.itemCount).toBe(4);

    const doc = { ...sampleDocument(), name: 'Empresa X — Matriz' };
    doc.variables[1]!.value = null as unknown as string; // mantém o segredo atual
    const updated = await t.app.inject({
      method: 'PUT',
      url: `/api/profiles/${profile.id}`,
      payload: doc,
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<ProfileDto>().hasUnpublishedChanges).toBe(true);

    const secret = await t.app.inject({
      method: 'GET',
      url: `/api/profiles/${profile.id}/secrets/adminPassword`,
    });
    expect(secret.json()).toEqual({ key: 'adminPassword', value: 'S3nh@Forte!' });

    const v2 = await t.app.inject({ method: 'POST', url: `/api/profiles/${profile.id}/publish` });
    expect(v2.json<ProfileDto>().version).toBe(2);
    expect(await t.db.select().from(profileVersions).all()).toHaveLength(2);
  });

  it('nunca expõe nem grava segredos em texto puro', async () => {
    const profile = await createPublishedProfile();
    const adminVar = profile.variables.find((v) => v.key === 'adminPassword')!;
    expect(adminVar.value).toBeNull();
    expect(adminVar.hasValue).toBe(true);

    const rawVar = (await t.db.select().from(profileVariables).all()).find(
      (v) => v.key === 'adminPassword',
    )!;
    expect(rawVar.value).toMatch(/^enc:v1:/);
    expect(rawVar.value).not.toContain('S3nh@Forte!');

    const rawSnapshot = (await t.db.select().from(profileVersions).get())!;
    expect(rawSnapshot.snapshotJson).not.toContain('S3nh@Forte!');
  });

  it('exporta YAML sem segredos e importa de volta', async () => {
    const profile = await createPublishedProfile();
    const exported = await t.app.inject({
      method: 'GET',
      url: `/api/profiles/${profile.id}/export`,
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.body).toContain('schema: benchcheck/profile@1');
    expect(exported.body).not.toContain('S3nh@Forte!');

    const imported = await t.app.inject({
      method: 'POST',
      url: '/api/profiles/import',
      payload: { yaml: exported.body },
    });
    expect(imported.statusCode).toBe(201);
    const copy = imported.json<ProfileDto>();
    expect(copy.id).not.toBe(profile.id);
    expect(copy.categories.map((c) => c.id)).toEqual(['os', 'accounts']);
    expect(copy.variables.find((v) => v.key === 'adminPassword')!.hasValue).toBe(false);
  });

  it('retorna 400 com detalhes para documento inválido', async () => {
    const doc = sampleDocument();
    doc.categories[0]!.items[1]!.visibleWhen = {
      op: 'answerIs',
      itemId: 'nao-existe',
      optionId: 'x',
    };
    const res = await t.app.inject({ method: 'POST', url: '/api/profiles', payload: doc });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION');
    expect(res.json().error.details.issues[0].path).toContain('visibleWhen');
  });

  it('impede excluir perfil com histórico, mas permite arquivar', async () => {
    const profile = await createPublishedProfile();
    await startExecution(profile.id);
    const del = await t.app.inject({ method: 'DELETE', url: `/api/profiles/${profile.id}` });
    expect(del.statusCode).toBe(409);

    const archived = await t.app.inject({
      method: 'POST',
      url: `/api/profiles/${profile.id}/archive`,
      payload: { archived: true },
    });
    expect(archived.json<ProfileDto>().status).toBe('archived');
    const list = (await t.app.inject({ method: 'GET', url: '/api/profiles' })).json<
      ProfileSummaryDto[]
    >();
    expect(list).toHaveLength(0);
  });

  it('duplica um perfil mantendo o conteúdo', async () => {
    const profile = await createPublishedProfile();
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/profiles/${profile.id}/duplicate`,
    });
    const copy = res.json<ProfileDto>();
    expect(copy.name).toBe('Empresa X (cópia)');
    expect(copy.version).toBe(0);
    expect(copy.categories).toEqual(profile.categories);
  });
});

describe('Atendimentos (double checking)', () => {
  it('exige perfil publicado', async () => {
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/profiles',
      payload: sampleDocument(),
    });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/executions',
      payload: { profileId: created.json<ProfileDto>().id, asset: { hostname: 'NB-1' } },
    });
    expect(res.statusCode).toBe(422);
  });

  it('fluxo completo: decisão → condicionais → crítico bloqueia → conclusão → relatório', async () => {
    const profile = await createPublishedProfile();
    let exec = await startExecution(profile.id);
    expect(exec.asset).toEqual({
      hostname: 'NB-0042',
      assetTag: 'PAT-42',
      serialNumber: null,
      model: null,
    });
    expect(exec.items['install-pro']!.visible).toBe(false);
    expect(exec.progress.total).toBe(2);

    exec = (
      await patchItem(exec.id, 'license', { action: 'answer', optionId: 'no' })
    ).json<ExecutionDto>();
    expect(exec.items['install-home']!.visible).toBe(true);
    expect(exec.items['install-pro']!.visible).toBe(false);

    exec = (
      await patchItem(exec.id, 'license', { action: 'answer', optionId: 'yes' })
    ).json<ExecutionDto>();
    expect(exec.progress.pendingCriticalItemIds).toEqual(['install-pro']);

    const blocked = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${exec.id}/complete`,
      payload: { acknowledgePending: true },
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().error.message).toMatch(/crítico/);

    const hidden = await patchItem(exec.id, 'install-home', { action: 'check', checked: true });
    expect(hidden.statusCode).toBe(422);

    await patchItem(exec.id, 'install-pro', { action: 'check', checked: true });
    exec = (
      await patchItem(exec.id, 'local-admin', { action: 'check', checked: true })
    ).json<ExecutionDto>();
    expect(exec.progress.percent).toBe(100);

    const noted = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${exec.id}/notes`,
      payload: { text: 'Cliente pediu atalho do ERP na área de trabalho.' },
    });
    expect(noted.json<ExecutionDto>().notes).toHaveLength(1);

    const done = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${exec.id}/complete`,
      payload: { closingNote: 'Entregue ao usuário.' },
    });
    expect(done.statusCode).toBe(200);
    exec = done.json<ExecutionDto>();
    expect(exec.status).toBe('completed');
    expect(exec.events.map((e) => e.type)).toEqual([
      'started',
      'answered',
      'answered',
      'checked',
      'checked',
      'note_added',
      'completed',
    ]);

    const report = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${exec.id}/report.md`,
    });
    expect(report.statusCode).toBe(200);
    expect(report.body).toContain('# Relatório de formatação — NB-0042');
    expect(report.body).toContain('✅ Instalar Windows 11 Pro **[CRÍTICO]**');
    expect(report.body).not.toContain('Instalar Windows 11 Home');
    expect(report.body).not.toContain('S3nh@Forte!');

    const after = await patchItem(exec.id, 'local-admin', { action: 'check', checked: false });
    expect(after.statusCode).toBe(422);
  });

  it('anexa, entrega, inclui no relatório e remove evidências com trilha de auditoria', async () => {
    const profile = await createPublishedProfile();
    const execution = await startExecution(profile.id);
    const png = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082',
      'hex',
    );
    const hidden = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${execution.id}/items/install-pro/evidence?fileName=hidden.png`,
      headers: { 'content-type': 'image/png' },
      payload: png,
    });
    expect(hidden.statusCode).toBe(422);

    const uploaded = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${execution.id}/items/license/evidence?fileName=${encodeURIComponent('C:\\temp\\bios.png')}`,
      headers: { 'content-type': 'image/png' },
      payload: png,
    });
    expect(uploaded.statusCode).toBe(201);
    const updated = uploaded.json<ExecutionDto>();
    const evidence = updated.items.license!.evidence[0]!;
    expect(evidence.fileName).toBe('bios.png');
    expect(evidence.size).toBe(png.length);
    expect(await t.db.select().from(executionEvidence).all()).toHaveLength(1);
    expect(updated.events.map((event) => event.type)).toEqual(['started', 'evidence_added']);

    const image = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${execution.id}/evidence/${evidence.id}`,
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.rawPayload).toEqual(png);

    const report = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${execution.id}/report.md`,
    });
    expect(report.body).toContain(
      `[bios.png](/api/executions/${execution.id}/evidence/${evidence.id})`,
    );

    const removed = await t.app.inject({
      method: 'DELETE',
      url: `/api/executions/${execution.id}/evidence/${evidence.id}`,
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json<ExecutionDto>().items.license!.evidence).toEqual([]);
    expect(removed.json<ExecutionDto>().events.map((event) => event.type)).toEqual([
      'started',
      'evidence_added',
      'evidence_removed',
    ]);
    expect(await t.db.select().from(executionEvidence).all()).toHaveLength(0);
  });

  it('mantém o snapshot do perfil mesmo após o perfil ser alterado', async () => {
    const profile = await createPublishedProfile();
    const exec = await startExecution(profile.id);

    const doc = sampleDocument();
    doc.categories[1]!.items[0]!.title = 'Título alterado depois';
    await t.app.inject({ method: 'PUT', url: `/api/profiles/${profile.id}`, payload: doc });
    await t.app.inject({ method: 'POST', url: `/api/profiles/${profile.id}/publish` });

    const reloaded = (
      await t.app.inject({ method: 'GET', url: `/api/executions/${exec.id}` })
    ).json<ExecutionDto>();
    expect(reloaded.profileVersion).toBe(1);
    expect(reloaded.snapshot.categories[1]!.items[0]!.title).toBe('Criar usuário local admin');

    const secret = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${exec.id}/secrets/adminPassword`,
    });
    expect(secret.json().value).toBe('S3nh@Forte!');
  });

  it('lista e filtra atendimentos por busca e status', async () => {
    const profile = await createPublishedProfile();
    await startExecution(profile.id);
    const second = await t.app.inject({
      method: 'POST',
      url: '/api/executions',
      payload: { profileId: profile.id, asset: { hostname: 'DESK-7', serialNumber: 'SN999' } },
    });
    await t.app.inject({
      method: 'POST',
      url: `/api/executions/${second.json<ExecutionDto>().id}/abort`,
      payload: { reason: 'Máquina com defeito de hardware' },
    });

    const all = (await t.app.inject({ method: 'GET', url: '/api/executions' })).json<unknown[]>();
    expect(all).toHaveLength(2);
    const bySerial = (
      await t.app.inject({ method: 'GET', url: '/api/executions?search=SN99' })
    ).json<unknown[]>();
    expect(bySerial).toHaveLength(1);
    const running = (
      await t.app.inject({ method: 'GET', url: '/api/executions?status=in_progress' })
    ).json<Array<{ asset: { hostname: string } }>>();
    expect(running.map((e) => e.asset.hostname)).toEqual(['NB-0042']);
  });
});
