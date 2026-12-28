import { describe, expect, it } from 'vitest';
import {
  loadConfig,
  vercelConfigProblems,
  vercelHosts,
} from '../../src/infrastructure/config/config';

/** Valores inventados: só o formato importa. */
const VERCEL_ENV = {
  VERCEL: '1',
  MASTER_KEY: 'chave-de-teste',
  DATABASE_URL: 'libsql://benchcheck-exemplo.turso.io',
  TURSO_AUTH_TOKEN: 'token-de-teste',
  BLOB_READ_WRITE_TOKEN: 'blob-de-teste',
  ALLOWED_EMAIL_DOMAINS: 'hinfoluz.com.br',
  VERCEL_PROJECT_PRODUCTION_URL: 'benchcheck.vercel.app',
  VERCEL_URL: 'benchcheck-abc123.vercel.app',
};

describe('configuração no Vercel', () => {
  it('sobe com tudo definido: HTTPS, proxy confiável, hosts do Vercel e sem modo local', () => {
    const config = loadConfig(VERCEL_ENV);
    expect(config.isVercel).toBe(true);
    expect(config.secureCookies).toBe(true);
    expect(config.trustProxy).toBe(true);
    expect(config.localModeWithoutAccounts).toBe(false);
    expect(config.blobToken).toBe('blob-de-teste');
    expect(config.allowedHosts).toEqual(
      expect.arrayContaining(['benchcheck.vercel.app', 'benchcheck-abc123.vercel.app']),
    );
  });

  it('recusa subir sem as variáveis obrigatórias e cita só os nomes', () => {
    const { TURSO_AUTH_TOKEN: _t, BLOB_READ_WRITE_TOKEN: _b, ...partial } = VERCEL_ENV;
    expect(() => loadConfig(partial)).toThrow(
      /TURSO_AUTH_TOKEN não definida; BLOB_READ_WRITE_TOKEN não definida/,
    );
    try {
      loadConfig(partial);
    } catch (error) {
      expect(String(error)).not.toContain('chave-de-teste');
    }
  });

  it('recusa banco em arquivo, que sumiria a cada instância nova', () => {
    expect(vercelConfigProblems({ ...VERCEL_ENV, DATABASE_URL: 'data/benchcheck.db' })).toEqual([
      'DATABASE_URL precisa ser libsql:// ou https://',
    ]);
  });

  it('lê só o nome do host das variáveis do Vercel', () => {
    expect(
      vercelHosts({ VERCEL_URL: 'https://Bench-1.vercel.app/x', VERCEL_BRANCH_URL: '' }),
    ).toEqual(['bench-1.vercel.app']);
  });

  it('fora do Vercel nada disso é exigido', () => {
    const config = loadConfig({ MASTER_KEY: 'chave-de-teste' });
    expect(config.isVercel).toBe(false);
    expect(config.trustProxy).toBe(false);
    expect(config.localModeWithoutAccounts).toBe(true);
    expect(config.blobToken).toBeUndefined();
  });
});

describe('MASTER_KEY_PREVIOUS (troca de chave)', () => {
  const key = (n: number) => Buffer.alloc(32, n).toString('base64');

  it('vazia fora de uma troca; aceita uma ou mais chaves antigas e ignora a repetida', () => {
    expect(loadConfig({ MASTER_KEY: key(1) }).masterKeyPrevious).toEqual([]);
    expect(
      loadConfig({ MASTER_KEY: key(1), MASTER_KEY_PREVIOUS: `${key(2)}, ${key(3)},${key(1)}` })
        .masterKeyPrevious,
    ).toEqual([key(2), key(3)]);
  });

  it('recusa chave antiga com tamanho errado, sem mostrar o valor', () => {
    const run = () => loadConfig({ MASTER_KEY: key(1), MASTER_KEY_PREVIOUS: 'curta-demais' });
    expect(run).toThrow(/MASTER_KEY_PREVIOUS inválida/);
    expect(run).not.toThrow(/curta-demais/);
  });

  it('vale também no Vercel', () => {
    expect(loadConfig({ ...VERCEL_ENV, MASTER_KEY_PREVIOUS: key(2) }).masterKeyPrevious).toEqual([
      key(2),
    ]);
    expect(() => loadConfig({ ...VERCEL_ENV, MASTER_KEY_PREVIOUS: 'x' })).toThrow(/PREVIOUS/);
  });
});

describe('envio por e-mail (Resend)', () => {
  it('desligado sem as variáveis; ligado com as duas', () => {
    expect(loadConfig({ MASTER_KEY: 'k' }).mail).toBeUndefined();
    expect(
      loadConfig({
        MASTER_KEY: 'k',
        RESEND_API_KEY: 're_x',
        REPORT_EMAIL_FROM: 'Kintsugi <relatorios@hinfoluz.com.br>',
      }).mail,
    ).toEqual({ apiKey: 're_x', from: 'Kintsugi <relatorios@hinfoluz.com.br>' });
    expect(
      loadConfig({
        MASTER_KEY: 'k',
        RESEND_API_KEY: 're_x',
        REPORT_EMAIL_FROM: 'r@hinfoluz.com.br',
      }).mail?.from,
    ).toBe('r@hinfoluz.com.br');
  });

  it('exige as duas juntas e um remetente válido, sem mostrar a chave', () => {
    const run = (env: Record<string, string>) => () => loadConfig({ MASTER_KEY: 'k', ...env });
    expect(run({ RESEND_API_KEY: 're_segredo' })).toThrow(/REPORT_EMAIL_FROM/);
    expect(run({ RESEND_API_KEY: 're_segredo' })).not.toThrow(/re_segredo/);
    expect(run({ REPORT_EMAIL_FROM: 'r@hinfoluz.com.br' })).toThrow(/RESEND_API_KEY/);
    for (const from of ['sem-arroba', 'Kintsugi <r@hinfoluz.com.br', 'r@hinfoluz.com.br\r\nBcc: x'])
      expect(run({ RESEND_API_KEY: 're_x', REPORT_EMAIL_FROM: from }), from).toThrow(/inválido/);
  });
});
