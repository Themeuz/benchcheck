import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { can, USER_ROLES, type Permission, type UserRole } from '../../src/domain';
import type { RouteAccess } from '../../src/presentation/http/access';
import { createTestApp, nextIp, signIn, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.close());

/**
 * Tabela completa e explícita. Rota nova sem entrada aqui faz o teste falhar:
 * quem cria a rota precisa decidir, de propósito, quem pode usá-la.
 */
const EXPECTED: Record<string, RouteAccess> = {
  'GET /api/health': 'public',
  'POST /api/auth/login': 'public',
  'POST /api/auth/logout': 'public',
  'GET /api/auth/session': 'public',
  'POST /api/auth/password': 'authenticated',
  'GET /api/me': 'authenticated',
  'GET /api/dashboard': 'dashboard:view',

  'GET /api/profiles': 'profiles:view',
  'GET /api/profiles/:id': 'profiles:view',
  'POST /api/profiles': 'profiles:manage',
  'PUT /api/profiles/:id': 'profiles:manage',
  'DELETE /api/profiles/:id': 'profiles:manage',
  'POST /api/profiles/:id/publish': 'profiles:manage',
  'POST /api/profiles/:id/duplicate': 'profiles:manage',
  'POST /api/profiles/:id/archive': 'profiles:manage',
  'GET /api/profiles/:id/export': 'profiles:manage',
  'POST /api/profiles/import': 'profiles:manage',
  'GET /api/profiles/:id/secrets/:key': 'profiles:revealSecrets',

  'GET /api/executions': 'executions:run',
  'POST /api/executions': 'executions:run',
  'POST /api/executions/:id/duplicate': 'executions:run',
  'GET /api/executions/:id/report.pdf': 'executions:run',
  'POST /api/executions/:id/report/email': 'executions:run',
  'GET /api/executions/:id': 'executions:run',
  'PATCH /api/executions/:id/items/:itemId': 'executions:run',
  'POST /api/executions/:id/notes': 'executions:run',
  'POST /api/executions/:id/items/:itemId/evidence': 'executions:run',
  'DELETE /api/executions/:id/evidence/:evidenceId': 'executions:run',
  'GET /api/executions/:id/evidence/:evidenceId': 'executions:run',
  'POST /api/executions/:id/complete': 'executions:run',
  'POST /api/executions/:id/abort': 'executions:run',
  'GET /api/executions/:id/report.md': 'executions:run',
  'GET /api/executions/:id/secrets/:key': 'executions:revealSecrets',
  'DELETE /api/executions/:id': 'executions:delete',
  'POST /api/executions/:id/restore': 'executions:delete',
  'POST /api/executions/:id/reopen': 'executions:reopen',

  'GET /api/users': 'users:manage',
  'POST /api/users': 'users:manage',
  'PATCH /api/users/:id': 'users:manage',
  'POST /api/users/:id/active': 'users:manage',
  'POST /api/users/:id/reset-password': 'users:manage',
  'POST /api/users/:id/revoke-sessions': 'users:manage',
  'GET /api/audit': 'audit:view',
};

const table = () =>
  Object.fromEntries(t.app.accessTable.map((r) => [`${r.method} ${r.url}`, r.access]));

const fill = (url: string) => url.replace(/:[A-Za-z]+/g, 'nao-existe');

describe('acesso declarado em toda rota', () => {
  it('a tabela de rotas é exatamente a esperada', async () => {
    await t.app.ready();
    expect(table()).toEqual(EXPECTED);
  });

  it('o servidor não aceita rota /api sem acesso declarado', () => {
    expect(() => t.app.get('/api/sem-acesso', async () => 'x')).toThrow(
      /Rota sem acesso declarado/,
    );
  });
});

describe('cargos × rotas', () => {
  it('cada cargo recebe 403 só onde não tem a permissão, e nunca 401 com sessão válida', async () => {
    await t.app.ready();
    const sessions = {} as Record<UserRole, string>;
    for (const role of USER_ROLES)
      sessions[role] = (await signIn(t, { email: `${role}@hinfoluz.com.br`, role })).cookie;

    const failures: string[] = [];
    for (const [route, access] of Object.entries(EXPECTED)) {
      if (access === 'public' || access === 'authenticated') continue;
      const [method, url] = route.split(' ') as [string, string];
      for (const role of USER_ROLES) {
        const res = await t.app.inject({
          method: method as 'GET',
          url: fill(url),
          headers: { cookie: sessions[role] },
          remoteAddress: nextIp(),
          ...(method === 'GET' || method === 'DELETE' ? {} : { payload: {} }),
        });
        const allowed = can(role, access as Permission);
        const ok = allowed ? ![401, 403].includes(res.statusCode) : res.statusCode === 403;
        if (!ok) failures.push(`${role} ${route} → ${res.statusCode}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('sem sessão, só as rotas públicas respondem depois que existe uma conta', async () => {
    await signIn(t, { email: 'admin@hinfoluz.com.br', role: 'admin' });
    const failures: string[] = [];
    for (const [route, access] of Object.entries(EXPECTED)) {
      if (access === 'public') continue;
      const [method, url] = route.split(' ') as [string, string];
      const res = await t.app.inject({
        method: method as 'GET',
        url: fill(url),
        remoteAddress: nextIp(),
      });
      if (res.statusCode !== 401) failures.push(`${route} → ${res.statusCode}`);
    }
    expect(failures).toEqual([]);
    expect((await t.app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
  });

  it('o 403 recusa antes de receber o corpo (upload de quem não pode)', async () => {
    // Técnico Jr não pode importar perfil; o corpo malformado nem chega a ser lido.
    const { cookie } = await signIn(t, { email: 'jr@hinfoluz.com.br', role: 'junior' });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/profiles/import',
      headers: { cookie, 'content-type': 'application/json' },
      payload: '{"yaml": "x"',
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });
});

describe('senha provisória', () => {
  it('até trocar a senha, só /api/me e a troca de senha funcionam', async () => {
    const { cookie } = await signIn(t, {
      email: 'novo@hinfoluz.com.br',
      role: 'admin',
      temporary: true,
    });
    const blocked = await t.app.inject({
      method: 'GET',
      url: '/api/profiles',
      headers: { cookie },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Troque a senha provisória para continuar.',
      details: { reason: 'PASSWORD_CHANGE_REQUIRED' },
    });

    const me = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ mode: 'account', mustChangePassword: true, role: 'admin' });
  });
});

describe('modo local sem contas', () => {
  it('sem contas, o técnico do .env usa tudo como antes', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/profiles' });
    expect(res.statusCode).toBe(200);
  });

  it('acaba assim que a primeira conta existe', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/me' })).json().mode).toBe('local');
    await signIn(t, { email: 'admin@hinfoluz.com.br', role: 'admin' });
    expect((await t.app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
  });

  it('fora do localhost (Vercel, Turso) nunca vale, mesmo sem contas', async () => {
    const remote = await createTestApp({}, { localMode: false });
    try {
      const res = await remote.app.inject({ method: 'GET', url: '/api/profiles' });
      expect(res.statusCode).toBe(401);
    } finally {
      await remote.close();
    }
  });

  it('não serve para criar contas: o primeiro admin nasce no terminal', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/users',
      payload: { name: 'Bia', email: 'bia@hinfoluz.com.br' },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/pnpm user:create-admin/);
  });
});
