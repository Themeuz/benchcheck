import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nodeHandler } from '../../src/presentation/http/nodeHandler';
import { FAKE_STRONG_PASSWORD } from '../fixtures/passwords';
import { createTestApp, signIn, type TestApp } from './helpers';

/** A função do Vercel recebe requisições Node; aqui um servidor http de verdade faz esse papel. */
let t: TestApp;
let server: Server;
let base: string;

async function listen(getApp: () => Promise<FastifyInstance>) {
  server = createServer(nodeHandler(getApp));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  t = await createTestApp({}, { localMode: false });
  await listen(async () => t.app);
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  await t.close();
});

describe('função do Vercel (nodeHandler)', () => {
  it('repassa status, cabeçalhos de segurança e corpo', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('login, cookie de sessão e saída funcionam pela função', async () => {
    await signIn(t, { email: 'ana@hinfoluz.com.br', role: 'admin' });
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ana@hinfoluz.com.br', password: FAKE_STRONG_PASSWORD }),
    });
    expect(login.status).toBe(200);
    const [setCookie] = login.headers.getSetCookie();
    expect(setCookie).toMatch(/HttpOnly/i);
    const cookie = setCookie!.split(';')[0]!;

    const session = await fetch(`${base}/api/auth/session`, { headers: { cookie } });
    expect(session.status).toBe(200);

    const logout = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { cookie } });
    expect(logout.status).toBe(204);
    expect(logout.headers.getSetCookie()[0]).toMatch(/Max-Age=0/);
    expect((await fetch(`${base}/api/auth/session`, { headers: { cookie } })).status).toBe(401);
  });

  it('recusa envio acima do limite sem chamar o app', async () => {
    const res = await fetch(`${base}/api/health`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(5 * 1024 * 1024 + 1),
    });
    expect(res.status).toBe(413);
  });

  it('se o sistema não montar (configuração), responde 500 sem detalhes', async () => {
    await new Promise((done) => server.close(done));
    await listen(async () => {
      throw new Error('Configuração incompleta no Vercel: TURSO_AUTH_TOKEN não definida');
    });
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('TURSO');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
