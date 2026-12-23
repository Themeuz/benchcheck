import type { ExecutionDto, ProfileDto } from '@benchcheck/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { executionEvidence } from '../../src/infrastructure/persistence/schema';
import { MemoryEvidenceFileStore } from '../fixtures/MemoryEvidenceFileStore';
import { createTestApp, sampleDocument, type TestApp } from './helpers';

/** PNG de 1 pixel. */
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082',
  'hex',
);

let t: TestApp;
let store: MemoryEvidenceFileStore;
beforeEach(async () => {
  store = new MemoryEvidenceFileStore();
  t = await createTestApp({}, { evidenceFiles: store });
});
afterEach(async () => {
  await t.close();
});

async function startExecution(): Promise<ExecutionDto> {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/profiles',
    payload: sampleDocument(),
  });
  const profile = created.json<ProfileDto>();
  await t.app.inject({ method: 'POST', url: `/api/profiles/${profile.id}/publish` });
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/executions',
    payload: { profileId: profile.id, asset: { hostname: 'NB-0042' } },
  });
  expect(res.statusCode).toBe(201);
  return res.json<ExecutionDto>();
}

const upload = (executionId: string) =>
  t.app.inject({
    method: 'POST',
    url: `/api/executions/${executionId}/items/license/evidence?fileName=bios.png`,
    headers: { 'content-type': 'image/png' },
    payload: PNG,
  });

describe('Fotos no armazenamento externo (Vercel Blob em produção)', () => {
  it('grava a foto fora do banco, entrega pela API e apaga junto com a evidência', async () => {
    const execution = await startExecution();
    const uploaded = await upload(execution.id);
    expect(uploaded.statusCode).toBe(201);
    const evidence = uploaded.json<ExecutionDto>().items.license!.evidence[0]!;

    const key = `evidence/${execution.id}/${evidence.id}`;
    expect(store.files.get(key)).toEqual({ data: new Uint8Array(PNG), contentType: 'image/png' });
    const [row] = await t.db.select().from(executionEvidence).all();
    expect(row!.data).toBeNull();
    expect(row!.storageKey).toBe(key);

    const image = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${execution.id}/evidence/${evidence.id}`,
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.rawPayload).toEqual(PNG);

    const removed = await t.app.inject({
      method: 'DELETE',
      url: `/api/executions/${execution.id}/evidence/${evidence.id}`,
    });
    expect(removed.statusCode).toBe(200);
    expect(store.files.size).toBe(0);
    expect(await t.db.select().from(executionEvidence).all()).toHaveLength(0);
  });

  it('se o armazenamento falhar, o atendimento não registra uma foto que não existe', async () => {
    const execution = await startExecution();
    store.failNextPut = true;
    const failed = await upload(execution.id);
    expect(failed.statusCode).toBe(500);
    expect(await t.db.select().from(executionEvidence).all()).toHaveLength(0);

    const after = await t.app.inject({ method: 'GET', url: `/api/executions/${execution.id}` });
    expect(after.json<ExecutionDto>().items.license!.evidence).toEqual([]);
    expect(after.json<ExecutionDto>().events.map((e) => e.type)).toEqual(['started']);
  });

  it('foto que sumiu do armazenamento responde 404 em vez de erro', async () => {
    const execution = await startExecution();
    const evidence = (await upload(execution.id)).json<ExecutionDto>().items.license!.evidence[0]!;
    store.files.clear();
    const image = await t.app.inject({
      method: 'GET',
      url: `/api/executions/${execution.id}/evidence/${evidence.id}`,
    });
    expect(image.statusCode).toBe(404);
  });
});
