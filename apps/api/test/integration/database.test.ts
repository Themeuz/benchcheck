import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql, type SQL } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../../src/container';
import { AesGcmSecretCipher } from '../../src/infrastructure/crypto/AesGcmSecretCipher';
import {
  openDatabase,
  resolveDatabaseUrl,
  type AppDatabase,
  type DatabaseHandle,
} from '../../src/infrastructure/persistence/database';
import { checklistItems, profileVariables } from '../../src/infrastructure/persistence/schema';
import { WriteQueue } from '../../src/infrastructure/persistence/WriteQueue';
import { systemClock, uuidGenerator } from '../../src/infrastructure/system';
import { sampleDocument } from './helpers';
import type { Actor } from '../../src/application/auth/Actor';

const LOCAL_ACTOR: Actor = {
  id: null,
  name: 'Técnico Teste',
  email: null,
  role: 'admin',
  mustChangePassword: false,
  mode: 'local',
};

/** Primeiro valor da primeira linha de uma consulta. */
async function scalar(db: AppDatabase, query: SQL): Promise<unknown> {
  const rows = await db.all<Record<string, unknown>>(query);
  return Object.values(rows[0] ?? {})[0];
}

let handle: DatabaseHandle | undefined;
let dir: string | undefined;
afterEach(() => {
  handle?.close();
  handle = undefined;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

/** Banco em arquivo de verdade: é onde gravações simultâneas podiam travar. */
async function fileContainer() {
  dir = mkdtempSync(join(tmpdir(), 'bc-db-'));
  handle = await openDatabase(join(dir, 'sub', 'bench.db'));
  const c = createContainer({
    db: handle.db,
    writes: handle.writes,
    cipher: new AesGcmSecretCipher(AesGcmSecretCipher.generateKey()),
    clock: systemClock,
    ids: uuidGenerator,
    settings: { technicianName: 'Técnico Teste' },
    auth: { allowedEmailDomains: ['hinfoluz.com.br'] },
  });
  return { c, db: handle.db, path: join(dir, 'sub', 'bench.db') };
}

describe('banco libSQL em arquivo', () => {
  it('cria a pasta só para o dono e liga WAL e chaves estrangeiras', async () => {
    const { db, path } = await fileContainer();
    expect(statSync(join(path, '..')).mode & 0o777).toBe(0o700);
    expect(await scalar(db, sql`PRAGMA journal_mode`)).toBe('wal');
    expect(Number(await scalar(db, sql`PRAGMA foreign_keys`))).toBe(1);
  });

  it('aguenta muitas gravações e leituras ao mesmo tempo sem SQLITE_BUSY', async () => {
    const { c } = await fileContainer();
    const created = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        c.profiles.create.execute({ ...sampleDocument(), name: `Empresa ${i}` }),
      ),
    );
    await Promise.all([
      ...created.map((p) => c.profiles.publish.execute(p.id)),
      ...created.map(() => c.profiles.list.execute(false)),
    ]);
    const started = await Promise.all(
      created.map((p, i) =>
        c.executions.start.execute(
          p.id,
          {
            hostname: `PC-${i}`,
            assetTag: null,
            serialNumber: null,
            model: null,
          },
          LOCAL_ACTOR,
        ),
      ),
    );
    expect(started).toHaveLength(15);
    expect(await c.profiles.list.execute(false)).toHaveLength(15);
  });

  it('apagar um perfil apaga variáveis e itens em cascata', async () => {
    const { c, db } = await fileContainer();
    const p = await c.profiles.create.execute(sampleDocument());
    expect((await db.select().from(checklistItems).all()).length).toBeGreaterThan(0);
    await c.profiles.delete.execute(p.id);
    expect(await db.select().from(profileVariables).all()).toHaveLength(0);
    expect(await db.select().from(checklistItems).all()).toHaveLength(0);
  });

  it('reabrir o mesmo arquivo não reaplica migrations nem perde dados', async () => {
    const { c, path } = await fileContainer();
    await c.profiles.create.execute(sampleDocument());
    handle!.close();
    handle = await openDatabase(path);
    expect(Number(await scalar(handle.db, sql`select count(*) from profiles`))).toBe(1);
  });
});

describe('resolveDatabaseUrl', () => {
  it('trata caminho, file:, memória e Turso', () => {
    expect(resolveDatabaseUrl(':memory:')).toBe(':memory:');
    expect(resolveDatabaseUrl('/tmp/a.db')).toBe('file:/tmp/a.db');
    expect(resolveDatabaseUrl('file:/tmp/a.db')).toBe('file:/tmp/a.db');
    expect(resolveDatabaseUrl('libsql://bench-x.turso.io')).toBe('libsql://bench-x.turso.io');
    expect(resolveDatabaseUrl('data/b.db')).toMatch(/^file:\/.*data\/b\.db$/);
  });
});

describe('WriteQueue', () => {
  it('executa em ordem, uma por vez', async () => {
    const q = new WriteQueue();
    const log: string[] = [];
    const task = (name: string, ms: number) => () =>
      new Promise<string>((r) =>
        setTimeout(() => {
          log.push(name);
          r(name);
        }, ms),
      );
    const results = await Promise.all([
      q.run(task('a', 30)),
      q.run(task('b', 1)),
      q.run(task('c', 10)),
    ]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['a', 'b', 'c']);
  });

  it('um erro não trava as gravações seguintes', async () => {
    const q = new WriteQueue();
    const failed = q.run(() => Promise.reject(new Error('falhou')));
    const next = q.run(async () => 'ok');
    await expect(failed).rejects.toThrow('falhou');
    await expect(next).resolves.toBe('ok');
  });
});
