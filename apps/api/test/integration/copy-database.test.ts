import type { ExecutionDto, ProfileDto } from '@benchcheck/contracts';
import { getTableName, is } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  copyDatabase,
  COPY_ORDER,
  countRows,
} from '../../src/infrastructure/persistence/copyDatabase';
import { openDatabase, type DatabaseHandle } from '../../src/infrastructure/persistence/database';
import * as schema from '../../src/infrastructure/persistence/schema';
import { MemoryEvidenceFileStore } from '../fixtures/MemoryEvidenceFileStore';
import { createTestApp, sampleDocument, signIn, type TestApp } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

let t: TestApp;
let store: MemoryEvidenceFileStore;
let source: DatabaseHandle;
let target: DatabaseHandle;

beforeEach(async () => {
  store = new MemoryEvidenceFileStore();
  t = await createTestApp({}, { evidenceFiles: store, localMode: false });
  source = { db: t.db, writes: t.writes, close: () => undefined };
  target = await openDatabase(':memory:');
});
afterEach(async () => {
  target.close();
  await t.close();
});

/** Conta, perfil com segredo, atendimento com foto no armazenamento externo e auditoria. */
async function fillSource() {
  const { cookie } = await signIn(t, { email: 'ana@hinfoluz.com.br', role: 'admin' });
  const headers = { cookie };
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/profiles',
    headers,
    payload: sampleDocument(),
  });
  const profile = created.json<ProfileDto>();
  await t.app.inject({ method: 'POST', url: `/api/profiles/${profile.id}/publish`, headers });
  const started = await t.app.inject({
    method: 'POST',
    url: '/api/executions',
    headers,
    payload: { profileId: profile.id, asset: { hostname: 'NB-1' } },
  });
  const execution = started.json<ExecutionDto>();
  const uploaded = await t.app.inject({
    method: 'POST',
    url: `/api/executions/${execution.id}/items/license/evidence?fileName=bios.png`,
    headers: { ...headers, 'content-type': 'image/png' },
    payload: PNG,
  });
  expect(uploaded.statusCode).toBe(201);
}

describe('cópia entre bancos (enviar ao Turso e backup do Turso)', () => {
  it('cobre todas as tabelas do schema', () => {
    const tables = Object.values(schema)
      .filter((v) => is(v, SQLiteTable))
      .map(getTableName);
    expect(COPY_ORDER.map(getTableName).sort()).toEqual(tables.sort());
  });

  it('copia tudo, com os segredos ainda cifrados e as fotos trazidas para dentro', async () => {
    await fillSource();
    const result = await copyDatabase(source, target, { readStoredEvidence: (k) => store.get(k) });

    for (const table of COPY_ORDER) {
      const name = getTableName(table);
      const [a, b] = await Promise.all([
        source.db.select().from(table),
        target.db.select().from(table),
      ]);
      expect(b.length, name).toBe(a.length);
      expect(result.rows[name]).toBe(a.length);
    }
    expect(result.rows.audit_log).toBeGreaterThan(0);
    expect(result.photosNotInlined).toBe(0);

    const [secretBefore] = await source.db.select().from(schema.profileVariables).all();
    const after = await target.db.select().from(schema.profileVariables).all();
    expect(after).toContainEqual(secretBefore);

    const [photo] = await target.db.select().from(schema.executionEvidence).all();
    expect(photo!.storageKey).toBeNull();
    expect(Buffer.from(photo!.data!)).toEqual(PNG);
  });

  it('sem leitor de fotos, mantém só a chave e avisa quantas ficaram de fora', async () => {
    await fillSource();
    const result = await copyDatabase(source, target);
    const [photo] = await target.db.select().from(schema.executionEvidence).all();
    expect(photo!.storageKey).toMatch(/^evidence\//);
    expect(photo!.data).toBeNull();
    expect(result.photosNotInlined).toBe(0);
  });

  it('recusa copiar para um banco que já tem dados', async () => {
    await fillSource();
    await copyDatabase(source, target);
    const before = await countRows(target);
    await expect(copyDatabase(source, target)).rejects.toThrow(/já tem dados/);
    expect(await countRows(target)).toBe(before);
  });
});
