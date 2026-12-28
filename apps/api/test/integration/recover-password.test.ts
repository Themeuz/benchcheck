import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditLog } from '../../src/infrastructure/persistence/schema';
import {
  FAKE_STRONG_PASSWORD,
  FAKE_STRONG_PASSWORD_2,
  FAKE_WEAK_PASSWORD,
  FAKE_WRONG_PASSWORD,
} from '../fixtures/passwords';
import { createTestApp, nextIp, signIn, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp({}, { localMode: false });
});
afterEach(() => t.close());

const EMAIL = 'ana.souza@hinfoluz.com.br';

const login = (email: string, password: string) =>
  t.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
    remoteAddress: nextIp(),
  });

async function errorCode(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
  throw new Error('esperava erro');
}

describe('recuperar a senha pelo terminal (pnpm user:reset-password)', () => {
  it('a senha antiga deixa de valer, a nova entra e a sessão aberta cai', async () => {
    const { cookie } = await signIn(t, { email: EMAIL, name: 'Ana Souza', role: 'admin' });
    const before = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(before.statusCode).toBe(200);

    await t.container.users.recoverPassword.execute({
      email: ' Ana.Souza@Hinfoluz.com.br ',
      password: FAKE_STRONG_PASSWORD_2,
    });

    expect((await login(EMAIL, FAKE_STRONG_PASSWORD)).statusCode).toBe(401);
    const entered = await login(EMAIL, FAKE_STRONG_PASSWORD_2);
    expect(entered.statusCode).toBe(200);
    expect(entered.json<{ mustChangePassword: boolean }>().mustChangePassword).toBe(false);
    const after = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(after.statusCode).toBe(401);
  });

  it('tira o bloqueio de 15 minutos por tentativas erradas', async () => {
    await signIn(t, { email: EMAIL, name: 'Ana Souza', role: 'admin' });
    for (let i = 0; i < 5; i++) await login(EMAIL, FAKE_WRONG_PASSWORD);
    expect((await login(EMAIL, FAKE_STRONG_PASSWORD)).statusCode).not.toBe(200);

    await t.container.users.recoverPassword.execute({
      email: EMAIL,
      password: FAKE_STRONG_PASSWORD_2,
    });
    expect((await login(EMAIL, FAKE_STRONG_PASSWORD_2)).statusCode).toBe(200);
  });

  it('registra na auditoria que foi feito pelo terminal, sem dados sensíveis', async () => {
    const { id } = await signIn(t, { email: EMAIL, name: 'Ana Souza', role: 'admin' });
    await t.container.users.recoverPassword.execute({
      email: EMAIL,
      password: FAKE_STRONG_PASSWORD_2,
    });
    const rows = await t.db.select().from(auditLog).all();
    const entry = rows.find((r) => r.action === 'user.password_reset');
    expect(entry).toMatchObject({ actorId: null, targetType: 'user', targetId: id });
    expect(JSON.parse(entry!.detail ?? '{}')).toEqual({ via: 'terminal', recovery: true });
    expect(JSON.stringify(rows)).not.toContain(FAKE_STRONG_PASSWORD_2);
  });

  it('segue a política de senha: recusa senha fraca ou com o próprio nome', async () => {
    await signIn(t, { email: EMAIL, name: 'Ana Souza', role: 'admin' });
    const run = (password: string) =>
      errorCode(() => t.container.users.recoverPassword.execute({ email: EMAIL, password }));
    expect(await run(FAKE_WEAK_PASSWORD)).toBe('VALIDATION');
    expect(await run('Ana-Souza-Cavalo-42')).toBe('VALIDATION');
    expect((await login(EMAIL, FAKE_STRONG_PASSWORD)).statusCode).toBe(200);
  });

  it('recusa e-mail desconhecido e conta desativada, sem mudar nada', async () => {
    const { id } = await signIn(t, { email: EMAIL, name: 'Ana Souza', role: 'admin' });
    await signIn(t, { email: 'bia@hinfoluz.com.br', name: 'Bia Lima', role: 'admin' });
    expect(
      await errorCode(() =>
        t.container.users.recoverPassword.execute({
          email: 'ninguem@hinfoluz.com.br',
          password: FAKE_STRONG_PASSWORD_2,
        }),
      ),
    ).toBe('NOT_FOUND');

    const admin = await signIn(t, { email: 'carla@hinfoluz.com.br', name: 'Carla', role: 'admin' });
    const disabled = await t.app.inject({
      method: 'POST',
      url: `/api/users/${id}/active`,
      headers: { cookie: admin.cookie },
      payload: { active: false },
    });
    expect(disabled.statusCode).toBe(200);
    expect(
      await errorCode(() =>
        t.container.users.recoverPassword.execute({
          email: EMAIL,
          password: FAKE_STRONG_PASSWORD_2,
        }),
      ),
    ).toBe('RULE_VIOLATION');
  });

  it('não existe rota HTTP para isso', async () => {
    const urls = t.app.accessTable.map((r) => r.url).join(' ');
    expect(urls).not.toMatch(/recover/);
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/recover',
      payload: { email: EMAIL, password: FAKE_STRONG_PASSWORD_2 },
    });
    expect(res.statusCode).toBe(404);
  });
});
