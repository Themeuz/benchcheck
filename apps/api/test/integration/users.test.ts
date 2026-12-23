import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DomainError, UserAccount } from '../../src/domain';
import { auditLog, users } from '../../src/infrastructure/persistence/schema';
import { createTestApp, fastHasher, TEST_EMAIL_DOMAINS, type TestApp } from './helpers';
import { createContainer } from '../../src/container';
import { AesGcmSecretCipher } from '../../src/infrastructure/crypto/AesGcmSecretCipher';
import { DrizzleUserRepository } from '../../src/infrastructure/persistence/repositories/DrizzleUserRepository';
import { uuidGenerator } from '../../src/infrastructure/system';
import {
  FAKE_PASSWORD_WITH_SURNAME,
  FAKE_STRONG_PASSWORD,
  FAKE_WEAK_PASSWORD,
} from '../fixtures/passwords';

let t: TestApp;
let c: ReturnType<typeof createContainer>;
beforeEach(async () => {
  t = await createTestApp();
  c = createContainer({
    db: t.db,
    writes: t.writes,
    cipher: new AesGcmSecretCipher(AesGcmSecretCipher.generateKey()),
    clock: { now: () => new Date('2026-12-23T12:00:00Z') },
    ids: uuidGenerator,
    settings: { technicianName: 'Técnico Teste' },
    auth: { allowedEmailDomains: TEST_EMAIL_DOMAINS },
    hasher: fastHasher,
  });
});
afterEach(() => t.close());

const admin = {
  name: 'Ana Souza',
  email: 'Ana.Souza@hinfoluz.com.br',
  password: FAKE_STRONG_PASSWORD,
};

async function code(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DomainError);
    return `${(e as DomainError).code}: ${(e as DomainError).message}`;
  }
  throw new Error('esperava erro');
}

describe('primeiro administrador', () => {
  it('cria administrador ativo, com a senha escolhida e sem troca obrigatória', async () => {
    const created = await c.users.createFirstAdmin.execute(admin);
    expect(created.role).toBe('admin');
    expect(created.email).toBe('ana.souza@hinfoluz.com.br');
    expect(created.mustChangePassword).toBe(false);

    const row = (await t.db.select().from(users).get())!;
    expect(row.passwordHash).not.toContain(admin.password);
    expect(await fastHasher.verify(admin.password, row.passwordHash)).toBe(true);
  });

  it('registra na auditoria sem dados sensíveis', async () => {
    const created = await c.users.createFirstAdmin.execute(admin);
    const entries = await t.db.select().from(auditLog).all();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: null,
      action: 'user.created',
      targetType: 'user',
      targetId: created.id,
    });
    expect(JSON.parse(entries[0]!.detail!)).toEqual({ role: 'admin', via: 'terminal' });
    expect(JSON.stringify(entries)).not.toContain(admin.password);
  });

  it('só funciona enquanto não existe administrador ativo', async () => {
    await c.users.createFirstAdmin.execute(admin);
    expect(
      await code(() =>
        c.users.createFirstAdmin.execute({ ...admin, email: 'outro@evolua.com.br' }),
      ),
    ).toMatch(/^RULE_VIOLATION: Já existe um administrador ativo/);
    expect(await t.db.select().from(users).all()).toHaveLength(1);
  });

  it('exige e-mail da empresa e senha forte', async () => {
    expect(
      await code(() => c.users.createFirstAdmin.execute({ ...admin, email: 'ana@gmail.com' })),
    ).toMatch(/^VALIDATION: Use um e-mail da empresa/);
    expect(
      await code(() =>
        c.users.createFirstAdmin.execute({ ...admin, password: FAKE_WEAK_PASSWORD }),
      ),
    ).toMatch(/^VALIDATION: Essa senha é fácil de adivinhar/);
    expect(
      await code(() =>
        c.users.createFirstAdmin.execute({ ...admin, password: FAKE_PASSWORD_WITH_SURNAME }),
      ),
    ).toMatch(/nome/);
    expect(await t.db.select().from(users).all()).toHaveLength(0);
    expect(await t.db.select().from(auditLog).all()).toHaveLength(0);
  });

  it('sem domínios configurados, recusa qualquer e-mail', async () => {
    const empty = createContainer({
      db: t.db,
      writes: t.writes,
      cipher: new AesGcmSecretCipher(AesGcmSecretCipher.generateKey()),
      clock: { now: () => new Date() },
      ids: uuidGenerator,
      settings: { technicianName: 'T' },
      auth: { allowedEmailDomains: [] },
      hasher: fastHasher,
    });
    expect(await code(() => empty.users.createFirstAdmin.execute(admin))).toMatch(/Nenhum domínio/);
  });
});

describe('repositório de contas', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const account = (id: string, email: string, role: 'junior' | 'admin' = 'junior') =>
    UserAccount.create({
      id,
      email,
      name: 'Pessoa Teste',
      role,
      temporaryPasswordHash: 'h',
      allowedDomains: TEST_EMAIL_DOMAINS,
      now,
    });

  it('salva, encontra por id e e-mail e devolve o estado igual', async () => {
    const repo = new DrizzleUserRepository(t.db, t.writes);
    const u = account('u1', 'Bia@Evolua.com.br');
    u.registerFailedLogin(now);
    await repo.save(u);
    expect((await repo.findById('u1'))!.snapshotState).toEqual(u.snapshotState);
    expect((await repo.findByEmail('bia@evolua.com.br'))!.id).toBe('u1');
    expect(await repo.findByEmail('nao@evolua.com.br')).toBeNull();
  });

  it('atualiza a mesma conta e conta só administradores ativos', async () => {
    const repo = new DrizzleUserRepository(t.db, t.writes);
    const a = account('a1', 'a1@hinfoluz.com.br', 'admin');
    const b = account('a2', 'a2@hinfoluz.com.br', 'admin');
    await repo.save(a);
    await repo.save(b);
    await repo.save(account('j1', 'j1@hinfoluz.com.br'));
    expect(await repo.countActiveAdmins()).toBe(2);
    b.disable({ actorId: 'a1', activeAdminCount: 2 }, now);
    await repo.save(b);
    expect(await repo.countActiveAdmins()).toBe(1);
    expect(await repo.list()).toHaveLength(3);
  });

  it('e-mail repetido vira CONFLICT, mesmo com maiúsculas diferentes', async () => {
    const repo = new DrizzleUserRepository(t.db, t.writes);
    await repo.save(account('u1', 'dup@hinfoluz.com.br'));
    expect(await code(() => repo.save(account('u2', 'DUP@hinfoluz.com.br')))).toBe(
      'CONFLICT: Já existe uma conta com este e-mail.',
    );
  });
});

describe('tabelas novas', () => {
  it('a auditoria recusa alteração e exclusão no próprio banco', async () => {
    await c.users.createFirstAdmin.execute(admin);
    await expect(t.db.update(auditLog).set({ action: 'x' }).run()).rejects.toThrow();
    await expect(t.db.delete(auditLog).run()).rejects.toThrow();
    expect(await t.db.select().from(auditLog).all()).toHaveLength(1);
  });

  it('atendimentos ganham autor e exclusão reversível', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/executions' });
    expect(res.statusCode).toBe(200);
    const cols = await t.db.all<{ name: string }>(
      sql`select name from pragma_table_info('executions')`,
    );
    expect(cols.map((x) => x.name)).toEqual(
      expect.arrayContaining(['created_by', 'deleted_at', 'deleted_by']),
    );
  });
});
