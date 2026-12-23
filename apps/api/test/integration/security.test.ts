import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { parseAllowedHosts } from '../../src/infrastructure/config/config';
import { CONTENT_SECURITY_POLICY, hostnameOf } from '../../src/presentation/http/security';
import { createTestApp, sampleDocument, type TestApp } from './helpers';

let t: TestApp | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

describe('Host e origem', () => {
  it('aceita localhost e recusa outro Host (DNS rebinding)', async () => {
    t = await createTestApp();
    expect((await t.app.inject({ url: '/api/health' })).statusCode).toBe(200);
    for (const host of ['127.0.0.1:4317', '[::1]:4317', 'LOCALHOST:5173'])
      expect((await t.app.inject({ url: '/api/health', headers: { host } })).statusCode).toBe(200);

    const res = await t.app.inject({ url: '/api/profiles', headers: { host: 'evil.example' } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });

  it('aceita hosts extras configurados', async () => {
    t = await createTestApp({ security: { allowedHosts: ['bench.exemplo.com.br'] } });
    const res = await t.app.inject({
      url: '/api/health',
      headers: { host: 'bench.exemplo.com.br' },
    });
    expect(res.statusCode).toBe(200);
  });

  it('recusa escrita vinda de outro site', async () => {
    t = await createTestApp();
    const fromEvil = await t.app.inject({
      method: 'POST',
      url: '/api/profiles',
      headers: { origin: 'https://evil.example' },
      payload: sampleDocument(),
    });
    expect(fromEvil.statusCode).toBe(403);

    const crossSite = await t.app.inject({
      method: 'POST',
      url: '/api/profiles',
      headers: { 'sec-fetch-site': 'cross-site' },
      payload: sampleDocument(),
    });
    expect(crossSite.statusCode).toBe(403);

    const sameSite = await t.app.inject({
      method: 'POST',
      url: '/api/profiles',
      headers: { origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin' },
      payload: sampleDocument(),
    });
    expect(sameSite.statusCode).toBe(201);
  });

  it('não aplica CORS: nenhuma origem externa recebe permissão de leitura', async () => {
    t = await createTestApp();
    const res = await t.app.inject({
      url: '/api/profiles',
      headers: { origin: 'https://evil.example' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('lê ALLOWED_HOSTS sempre com os nomes locais', () => {
    expect(parseAllowedHosts(' Bench.Exemplo.com , ,10.0.0.5')).toEqual([
      'localhost',
      '127.0.0.1',
      '::1',
      'bench.exemplo.com',
      '10.0.0.5',
    ]);
    expect(hostnameOf('[::1]:80')).toBe('::1');
    expect(hostnameOf(undefined)).toBeNull();
  });
});

describe('Cabeçalhos de segurança', () => {
  it('vão em toda resposta e a API não entra em cache', async () => {
    t = await createTestApp();
    const res = await t.app.inject({ url: '/api/profiles' });
    expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/script-src[^;]*unsafe-inline/);
  });
});

describe('Limite de requisições', () => {
  it('responde 429 em pt-BR depois do limite', async () => {
    t = await createTestApp({ security: { rateLimitMax: 3 } });
    for (let i = 0; i < 3; i++)
      expect((await t.app.inject({ url: '/api/health' })).statusCode).toBe(200);
    const res = await t.app.inject({ url: '/api/health' });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('RATE_LIMITED');
    expect(res.json().error.message).toMatch(/Muitas requisições/);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('rotas sensíveis têm limite próprio, menor que o geral', async () => {
    t = await createTestApp();
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/profiles',
      payload: sampleDocument(),
    });
    const id = created.json().id as string;
    let last = 0;
    for (let i = 0; i < 31; i++)
      last = (await t.app.inject({ url: `/api/profiles/${id}/secrets/x` })).statusCode;
    expect(last).toBe(429);
  });
});

describe('Validação de entrada', () => {
  it('recusa campos desconhecidos no corpo', async () => {
    t = await createTestApp();
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/executions',
      payload: {
        profileId: 'x',
        asset: { hostname: 'PC-01' },
        status: 'completed',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION');
  });

  it('recusa identificadores longos ou com caracteres estranhos na URL', async () => {
    t = await createTestApp();
    expect((await t.app.inject({ url: `/api/profiles/${'a'.repeat(65)}` })).statusCode).toBe(400);
    expect((await t.app.inject({ url: "/api/profiles/1'%20OR%201=1" })).statusCode).toBe(400);
  });

  it('trata texto de busca como dado, nunca como SQL', async () => {
    t = await createTestApp();
    const res = await t.app.inject({
      url: `/api/executions?search=${encodeURIComponent("' OR 1=1; DROP TABLE executions; --")}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
    expect((await t.app.inject({ url: '/api/executions' })).statusCode).toBe(200);
  });
});

describe('Frontend estático', () => {
  let dist: string;
  beforeAll(() => {
    dist = mkdtempSync(join(tmpdir(), 'bc-dist-'));
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>app</title>');
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)');
  });
  afterAll(() => rmSync(dist, { recursive: true, force: true }));

  it('serve arquivos, cai no index.html nas rotas do app e não sai da pasta', async () => {
    t = await createTestApp({ webDistPath: dist });
    expect((await t.app.inject({ url: '/assets/app.js' })).body).toBe('console.log(1)');

    const spa = await t.app.inject({ url: '/profiles/abc' });
    expect(spa.statusCode).toBe(200);
    expect(spa.body).toContain('<title>app</title>');
    expect(spa.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);

    for (const url of [
      '/../../package.json',
      '/assets/..%2f..%2fpackage.json',
      '/%2e%2e/package.json',
    ]) {
      const res = await t.app.inject({ url });
      expect(res.body).not.toContain('"name"');
    }

    const api404 = await t.app.inject({ url: '/api/nao-existe' });
    expect(api404.statusCode).toBe(404);
    expect(api404.json().error.code).toBe('NOT_FOUND');
  });
});
