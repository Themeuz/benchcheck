import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PasswordHasher } from '../../src/application/ports';
import { LOGIN_FAILED_MESSAGE } from '../../src/application/auth/AuthUseCases';
import {
  LOCK_DURATION_MS,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_MAX_AGE_MS,
  UserAccount,
  type UserRole,
} from '../../src/domain';
import { DrizzleUserRepository } from '../../src/infrastructure/persistence/repositories/DrizzleUserRepository';
import { auditLog, sessions } from '../../src/infrastructure/persistence/schema';
import { createTestApp, fastHasher, TEST_EMAIL_DOMAINS, type TestApp } from './helpers';
import {
  FAKE_STRONG_PASSWORD,
  FAKE_STRONG_PASSWORD_2,
  FAKE_WRONG_PASSWORD,
} from '../fixtures/passwords';

const PASSWORD = FAKE_STRONG_PASSWORD_2;
const NEW_PASSWORD = FAKE_STRONG_PASSWORD;
const MIN = 60_000;

let t: TestApp;
let verifyCalls = 0;
const countingHasher: PasswordHasher = {
  hash: (p) => fastHasher.hash(p),
  verify: (p, h) => {
    verifyCalls += 1;
    return fastHasher.verify(p, h);
  },
};

beforeEach(async () => {
  verifyCalls = 0;
  t = await createTestApp({}, { hasher: countingHasher });
});
afterEach(() => t.close());

async function addUser(
  opts: { email?: string; role?: UserRole; temporary?: boolean; disabled?: boolean } = {},
) {
  const repo = new DrizzleUserRepository(t.db, t.writes);
  const now = new Date('2026-01-01T09:00:00Z');
  const hash = await fastHasher.hash(PASSWORD);
  const user = UserAccount.create({
    id: `u-${Math.random().toString(36).slice(2)}`,
    email: opts.email ?? 'ana@hinfoluz.com.br',
    name: 'Ana Souza',
    role: opts.role,
    temporaryPasswordHash: hash,
    allowedDomains: TEST_EMAIL_DOMAINS,
    now,
  });
  if (!opts.temporary) user.changePassword(hash, now);
  if (opts.disabled) user.disable({ actorId: 'outro-admin', activeAdminCount: 2 }, now);
  await repo.save(user);
  return { repo, user };
}

const login = (email: string, password: string, headers: Record<string, string> = {}) =>
  t.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password }, headers });

const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const raw = res.headers['set-cookie'];
  return String(Array.isArray(raw) ? raw[0] : raw);
};
const tokenOf = (res: { headers: Record<string, unknown> }) =>
  /^bc_session=([^;]*)/.exec(cookieOf(res))?.[1] ?? '';

const session = (token: string) =>
  t.app.inject({
    method: 'GET',
    url: '/api/auth/session',
    headers: { cookie: `bc_session=${token}` },
  });

const actions = async () => (await t.db.select().from(auditLog).all()).map((r) => r.action);

describe('login', () => {
  it('abre a sessão num cookie HttpOnly e SameSite=Strict, sem token no corpo', async () => {
    await addUser();
    const res = await login(' Ana@Hinfoluz.com.br ', PASSWORD);
    expect(res.statusCode).toBe(200);

    const cookie = cookieOf(res);
    expect(cookie).toMatch(/^bc_session=[A-Za-z0-9_-]{43}; /);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain(`Max-Age=${SESSION_MAX_AGE_MS / 1000}`);
    expect(cookie).not.toContain('Secure');

    const token = tokenOf(res);
    expect(res.body).not.toContain(token);
    expect(res.json()).toMatchObject({
      user: { name: 'Ana Souza', email: 'ana@hinfoluz.com.br', role: 'junior' },
      mustChangePassword: false,
    });
    expect(res.json().user.permissions).toContain('executions:run');
    expect(res.json().user.permissions).not.toContain('users:manage');

    const me = await session(token);
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('ana@hinfoluz.com.br');
    expect(await actions()).toEqual(['session.login']);
  });

  it('guarda no banco só o hash do token', async () => {
    await addUser();
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const rows = await t.db.select().from(sessions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('responde igual para e-mail inexistente e senha errada, e confere a senha nos dois casos', async () => {
    await addUser();
    const unknown = await login('ninguem@hinfoluz.com.br', PASSWORD);
    const callsAfterUnknown = verifyCalls;
    const wrong = await login('ana@hinfoluz.com.br', 'Senha-Errada-123');

    for (const res of [unknown, wrong]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({
        error: { code: 'UNAUTHENTICATED', message: LOGIN_FAILED_MESSAGE },
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    // O e-mail inexistente também passa pelo scrypt (contra um hash falso).
    expect(callsAfterUnknown).toBe(1);
    expect(verifyCalls).toBe(2);

    const audit = await t.db.select().from(auditLog).all();
    expect(audit.map((r) => r.action)).toEqual(['session.login_failed', 'session.login_failed']);
    // Nada do que foi digitado vai para a auditoria.
    expect(JSON.stringify(audit)).not.toMatch(/ninguem|Senha-Errada|Lontra/);
  });

  it('bloqueia por 15 minutos depois de 5 erros seguidos, mesmo com a senha certa', async () => {
    await addUser();
    for (let i = 0; i < 5; i += 1) await login('ana@hinfoluz.com.br', `Errada-${i}-xxxxxx`);

    const blocked = await login('ana@hinfoluz.com.br', PASSWORD);
    expect(blocked.statusCode).toBe(401);
    expect(blocked.json().error.message).toBe(LOGIN_FAILED_MESSAGE);

    const audit = await t.db.select().from(auditLog).all();
    expect(audit.filter((r) => r.detail?.includes('"locked":true'))).toHaveLength(1);
    expect(audit.at(-1)!.detail).toContain('"reason":"locked"');

    t.advance(LOCK_DURATION_MS);
    expect((await login('ana@hinfoluz.com.br', PASSWORD)).statusCode).toBe(200);
  });

  it('recusa conta desativada com a mesma mensagem', async () => {
    await addUser({ disabled: true });
    const res = await login('ana@hinfoluz.com.br', PASSWORD);
    expect(res.statusCode).toBe(401);
    expect(res.json().error.message).toBe(LOGIN_FAILED_MESSAGE);
  });

  it('entrar de novo no mesmo navegador encerra a sessão anterior', async () => {
    await addUser();
    const first = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const second = await login('ana@hinfoluz.com.br', PASSWORD, { cookie: `bc_session=${first}` });
    expect(second.statusCode).toBe(200);
    expect((await session(first)).statusCode).toBe(401);
    expect((await session(tokenOf(second))).statusCode).toBe(200);
  });

  it('aceita só e-mail e senha no corpo', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ana@hinfoluz.com.br', password: PASSWORD, role: 'admin' },
    });
    expect(res.statusCode).toBe(400);
    expect((await login('', '')).statusCode).toBe(400);
  });

  it('recusa login vindo de outro site', async () => {
    await addUser();
    const res = await login('ana@hinfoluz.com.br', PASSWORD, { origin: 'https://evil.example' });
    expect(res.statusCode).toBe(403);
  });

  it('limita as tentativas por IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i += 1)
      codes.push((await login(`x${i}@hinfoluz.com.br`, 'qualquer-coisa')).statusCode);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes[10]).toBe(429);
  });
});

describe('sessão', () => {
  it('sem cookie, ou com cookie inválido, responde 401', async () => {
    const none = await t.app.inject({ method: 'GET', url: '/api/auth/session' });
    expect(none.statusCode).toBe(401);
    expect(none.json().error.code).toBe('UNAUTHENTICATED');
    expect((await session('nao-e-um-token')).statusCode).toBe(401);
    expect((await session('A'.repeat(43))).statusCode).toBe(401);
  });

  it('expira depois de 2 horas sem uso e apaga o cookie', async () => {
    await addUser();
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    t.advance(SESSION_IDLE_TIMEOUT_MS - 10 * MIN);
    expect((await session(token)).statusCode).toBe(200); // renova o "visto por último"
    t.advance(SESSION_IDLE_TIMEOUT_MS - 10 * MIN);
    expect((await session(token)).statusCode).toBe(200);

    t.advance(SESSION_IDLE_TIMEOUT_MS);
    const idle = await session(token);
    expect(idle.statusCode).toBe(401);
    expect(cookieOf(idle)).toMatch(/^bc_session=; .*Max-Age=0/);
  });

  it('expira depois de 12 horas mesmo com uso contínuo', async () => {
    await addUser();
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    for (let h = 0; h < 11; h += 1) {
      t.advance(60 * MIN);
      expect((await session(token)).statusCode).toBe(200);
    }
    t.advance(60 * MIN);
    expect((await session(token)).statusCode).toBe(401);
  });

  it('cai quando o administrador muda o cargo da conta', async () => {
    const { repo, user } = await addUser();
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const fresh = (await repo.findById(user.id))!;
    fresh.changeRole('pleno', { actorId: 'admin', activeAdminCount: 2 }, new Date('2027-01-01'));
    await repo.save(fresh);
    expect((await session(token)).statusCode).toBe(401);
  });

  it('logout encerra a sessão e apaga o cookie', async () => {
    await addUser();
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: `bc_session=${token}` },
    });
    expect(res.statusCode).toBe(204);
    expect(cookieOf(res)).toMatch(/^bc_session=; .*Max-Age=0/);
    expect((await session(token)).statusCode).toBe(401);
    expect(await actions()).toEqual(['session.login', 'session.logout']);

    // Sem sessão, o logout só apaga o cookie.
    expect((await t.app.inject({ method: 'POST', url: '/api/auth/logout' })).statusCode).toBe(204);
  });

  it('com HTTPS usa cookie __Host- com Secure e ignora o nome local', async () => {
    const secure = await createTestApp({ secureCookies: true });
    try {
      const repo = new DrizzleUserRepository(secure.db, secure.writes);
      const now = new Date('2026-01-01T09:00:00Z');
      const hash = await fastHasher.hash(PASSWORD);
      const user = UserAccount.create({
        id: 'u-secure',
        email: 'ana@hinfoluz.com.br',
        name: 'Ana Souza',
        temporaryPasswordHash: hash,
        allowedDomains: TEST_EMAIL_DOMAINS,
        now,
      });
      user.changePassword(hash, now);
      await repo.save(user);

      const res = await secure.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'ana@hinfoluz.com.br', password: PASSWORD },
      });
      const cookie = cookieOf(res);
      expect(cookie).toMatch(/^__Host-bc_session=/);
      expect(cookie).toContain('; Secure');
      const token = /^__Host-bc_session=([^;]*)/.exec(cookie)![1];

      const ok = await secure.app.inject({
        method: 'GET',
        url: '/api/auth/session',
        headers: { cookie: `__Host-bc_session=${token}` },
      });
      expect(ok.statusCode).toBe(200);
      const wrongName = await secure.app.inject({
        method: 'GET',
        url: '/api/auth/session',
        headers: { cookie: `bc_session=${token}` },
      });
      expect(wrongName.statusCode).toBe(401);
    } finally {
      await secure.close();
    }
  });
});

describe('troca de senha', () => {
  const change = (token: string, currentPassword: string, newPassword: string) =>
    t.app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { cookie: `bc_session=${token}` },
      payload: { currentPassword, newPassword },
    });

  it('senha provisória: entra, vê a obrigação de trocar e troca', async () => {
    const { repo, user } = await addUser({ temporary: true });
    const res = await login('ana@hinfoluz.com.br', PASSWORD);
    expect(res.json().mustChangePassword).toBe(true);
    const token = tokenOf(res);

    const changed = await change(token, PASSWORD, NEW_PASSWORD);
    expect(changed.statusCode).toBe(200);
    expect(changed.json().mustChangePassword).toBe(false);

    // Token novo; o antigo deixa de valer.
    const newToken = tokenOf(changed);
    expect(newToken).not.toBe(token);
    expect((await session(token)).statusCode).toBe(401);
    expect((await session(newToken)).statusCode).toBe(200);

    expect((await repo.findById(user.id))!.mustChangePassword).toBe(false);
    expect((await login('ana@hinfoluz.com.br', NEW_PASSWORD)).statusCode).toBe(200);
    expect((await login('ana@hinfoluz.com.br', PASSWORD)).statusCode).toBe(401);

    const audit = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'user.password_changed'))
      .all();
    expect(audit).toHaveLength(1);
    expect(audit[0]!.detail).toBe('{"wasTemporary":true}');
  });

  it('encerra as sessões abertas em outros navegadores', async () => {
    await addUser();
    const other = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const mine = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    expect((await change(mine, PASSWORD, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await session(other)).statusCode).toBe(401);
  });

  it('exige a senha atual e conta o erro como tentativa', async () => {
    const { repo, user } = await addUser({ temporary: true });
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));
    const res = await change(token, FAKE_WRONG_PASSWORD, NEW_PASSWORD);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.issues[0]).toEqual({
      path: 'currentPassword',
      message: 'A senha atual está incorreta.',
    });
    expect((await repo.findById(user.id))!.snapshotState.failedLoginAttempts).toBe(1);
  });

  it('aplica a política de senha e recusa repetir a atual', async () => {
    await addUser({ temporary: true });
    const token = tokenOf(await login('ana@hinfoluz.com.br', PASSWORD));

    const weak = await change(token, PASSWORD, 'curta');
    expect(weak.statusCode).toBe(400);
    expect(weak.json().error.details.issues[0].path).toBe('newPassword');

    const same = await change(token, PASSWORD, PASSWORD);
    expect(same.statusCode).toBe(400);
    expect(same.json().error.message).toMatch(/^Escolha uma senha diferente da atual\./);

    const withName = await change(token, PASSWORD, 'AnaSouza-2026-forte!');
    expect(withName.statusCode).toBe(400);
  });

  it('sem sessão responde 401', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
    });
    expect(res.statusCode).toBe(401);
  });
});
