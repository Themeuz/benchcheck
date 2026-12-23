import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TEMPORARY_PASSWORD_LENGTH } from '../../src/domain';
import { auditLog } from '../../src/infrastructure/persistence/schema';
import { FAKE_STRONG_PASSWORD_2 } from '../fixtures/passwords';
import { createTestApp, nextIp, signIn, type TestApp } from './helpers';

let t: TestApp;
let admin: { cookie: string; id: string };

beforeEach(async () => {
  t = await createTestApp();
  admin = await signIn(t, { email: 'admin@hinfoluz.com.br', name: 'Admin', role: 'admin' });
});
afterEach(() => t.close());

const call = (method: string, url: string, payload?: unknown, cookie = admin.cookie) =>
  t.app.inject({
    method: method as 'GET',
    url,
    headers: { cookie },
    remoteAddress: nextIp(),
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

const login = (email: string, password: string) =>
  t.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
    remoteAddress: nextIp(),
  });

async function createBia(role?: string) {
  const res = await call('POST', '/api/users', {
    name: 'Bia Lima',
    email: 'Bia@Evolua.com.br',
    ...(role ? { role } : {}),
  });
  expect(res.statusCode).toBe(201);
  return res.json() as { user: { id: string; role: string }; temporaryPassword: string };
}

describe('criar conta', () => {
  it('nasce como Técnico Jr, com senha provisória de 16 caracteres que só aparece uma vez', async () => {
    const { user, temporaryPassword } = await createBia();
    expect(user).toMatchObject({
      name: 'Bia Lima',
      email: 'bia@evolua.com.br',
      role: 'junior',
      status: 'active',
      mustChangePassword: true,
      lastLoginAt: null,
    });
    expect(temporaryPassword).toHaveLength(TEMPORARY_PASSWORD_LENGTH);

    // A pessoa entra com a provisória e precisa trocar.
    const res = await login('bia@evolua.com.br', temporaryPassword);
    expect(res.statusCode).toBe(200);
    expect(res.json().mustChangePassword).toBe(true);

    // A listagem nunca devolve senha nem hash.
    const list = await call('GET', '/api/users');
    expect(list.body).not.toContain(temporaryPassword);
    expect(list.body).not.toMatch(/scrypt|passwordHash/);
    expect(list.json().map((u: { email: string }) => u.email)).toEqual([
      'admin@hinfoluz.com.br',
      'bia@evolua.com.br',
    ]);
  });

  it('o administrador pode escolher outro cargo ao criar', async () => {
    expect((await createBia('pleno')).user.role).toBe('pleno');
  });

  it('recusa e-mail de outro domínio, subdomínio, repetido e campos extras', async () => {
    const other = await call('POST', '/api/users', { name: 'X', email: 'x@gmail.com' });
    expect(other.statusCode).toBe(400);
    expect(other.json().error.message).toMatch(/e-mail da empresa/);
    const sub = await call('POST', '/api/users', { name: 'X', email: 'x@ti.hinfoluz.com.br' });
    expect(sub.statusCode).toBe(400);

    await createBia();
    const dup = await call('POST', '/api/users', { name: 'Outra', email: 'bia@evolua.com.br' });
    expect(dup.statusCode).toBe(409);

    const extra = await call('POST', '/api/users', {
      name: 'X',
      email: 'x@evolua.com.br',
      password: 'escolhida-pelo-admin',
    });
    expect(extra.statusCode).toBe(400);
  });
});

describe('alterar conta', () => {
  it('promover encerra as sessões da pessoa e fica na auditoria', async () => {
    const { user, temporaryPassword } = await createBia();
    const biaCookie = String(
      (await login('bia@evolua.com.br', temporaryPassword)).headers['set-cookie'],
    ).split(';')[0]!;
    expect((await call('GET', '/api/me', undefined, biaCookie)).statusCode).toBe(200);

    const res = await call('PATCH', `/api/users/${user.id}`, { role: 'pleno', name: 'Bia L.' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ role: 'pleno', name: 'Bia L.' });
    expect((await call('GET', '/api/me', undefined, biaCookie)).statusCode).toBe(401);

    const audit = await call('GET', `/api/audit?targetType=user&targetId=${user.id}`);
    expect(audit.json()[0]).toMatchObject({
      action: 'user.updated',
      actorName: 'Admin',
      detail: { fields: ['name', 'role'], roleFrom: 'junior', roleTo: 'pleno' },
    });
  });

  it('não deixa o sistema sem administrador nem desativar a própria conta', async () => {
    const demote = await call('PATCH', `/api/users/${admin.id}`, { role: 'pleno' });
    expect(demote.statusCode).toBe(422);
    expect(demote.json().error.message).toMatch(/pelo menos um administrador/);

    const self = await call('POST', `/api/users/${admin.id}/active`, { active: false });
    expect(self.statusCode).toBe(422);
    expect(self.json().error.message).toMatch(/própria conta/);

    expect((await call('PATCH', `/api/users/${admin.id}`, {})).statusCode).toBe(400);
  });

  it('desativar impede o login e reativar devolve o acesso', async () => {
    const { user, temporaryPassword } = await createBia();
    const off = await call('POST', `/api/users/${user.id}/active`, { active: false });
    expect(off.json().status).toBe('disabled');
    expect((await login('bia@evolua.com.br', temporaryPassword)).statusCode).toBe(401);

    const on = await call('POST', `/api/users/${user.id}/active`, { active: true });
    expect(on.json().status).toBe('active');
    expect((await login('bia@evolua.com.br', temporaryPassword)).statusCode).toBe(200);
  });

  it('nova senha provisória invalida a anterior e as sessões', async () => {
    const { user, temporaryPassword } = await createBia();
    const res = await call('POST', `/api/users/${user.id}/reset-password`);
    expect(res.statusCode).toBe(200);
    const fresh = res.json().temporaryPassword as string;
    expect(fresh).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
    expect(fresh).not.toBe(temporaryPassword);
    expect((await login('bia@evolua.com.br', temporaryPassword)).statusCode).toBe(401);
    expect((await login('bia@evolua.com.br', fresh)).statusCode).toBe(200);
  });

  it('encerrar sessões derruba a pessoa sem mudar mais nada', async () => {
    const { user, temporaryPassword } = await createBia();
    const login1 = await login('bia@evolua.com.br', temporaryPassword);
    const cookie = String(login1.headers['set-cookie']).split(';')[0]!;
    expect((await call('POST', `/api/users/${user.id}/revoke-sessions`)).statusCode).toBe(204);
    expect((await call('GET', '/api/me', undefined, cookie)).statusCode).toBe(401);
    expect((await login('bia@evolua.com.br', temporaryPassword)).statusCode).toBe(200);
  });

  it('conta inexistente responde 404', async () => {
    expect((await call('POST', '/api/users/nao-existe/reset-password')).statusCode).toBe(404);
  });
});

describe('auditoria', () => {
  it('registra cada ação de conta sem nenhuma senha', async () => {
    const { user, temporaryPassword } = await createBia();
    await call('POST', `/api/users/${user.id}/reset-password`);
    await login('bia@evolua.com.br', FAKE_STRONG_PASSWORD_2);

    const res = await call('GET', '/api/audit?limit=10');
    expect(res.statusCode).toBe(200);
    const actions = res.json().map((e: { action: string }) => e.action);
    expect(actions.slice(0, 3)).toEqual([
      'session.login_failed',
      'user.password_reset',
      'user.created',
    ]);

    const rows = await t.db.select().from(auditLog).all();
    expect(JSON.stringify(rows)).not.toContain(temporaryPassword);
    expect(JSON.stringify(res.json())).not.toContain(temporaryPassword);
  });

  it('pagina do mais recente para o mais antigo', async () => {
    await createBia();
    const first = (await call('GET', '/api/audit?limit=1')).json();
    expect(first).toHaveLength(1);
    const next = (await call('GET', `/api/audit?limit=1&beforeId=${first[0].id}`)).json();
    expect(next[0].id).toBeLessThan(first[0].id);
  });
});
