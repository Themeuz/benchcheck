import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCRYPT,
  ScryptPasswordHasher,
} from '../../src/infrastructure/crypto/ScryptPasswordHasher';
import { FAKE_STRONG_PASSWORD } from '../fixtures/passwords';

const hasher = new ScryptPasswordHasher({ ...DEFAULT_SCRYPT, N: 2 ** 10 });

describe('ScryptPasswordHasher', () => {
  it('confere a senha certa e recusa a errada', async () => {
    const hash = await hasher.hash(FAKE_STRONG_PASSWORD);
    expect(await hasher.verify(FAKE_STRONG_PASSWORD, hash)).toBe(true);
    expect(await hasher.verify('cavalo-azul-grampo-42', hash)).toBe(false);
    expect(await hasher.verify('', hash)).toBe(false);
  });

  it('não guarda a senha e usa sal diferente a cada hash', async () => {
    const a = await hasher.hash(FAKE_STRONG_PASSWORD);
    const b = await hasher.hash(FAKE_STRONG_PASSWORD);
    expect(a).not.toBe(b);
    expect(a).not.toContain('Cavalo');
    expect(a).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  });

  it('padrão de produção usa N=2^15 gravado no hash', async () => {
    const hash = await new ScryptPasswordHasher().hash(FAKE_STRONG_PASSWORD);
    expect(hash.split('$')[1]).toBe(String(2 ** 15));
  });

  it('confere hash antigo mesmo depois de mudar o custo padrão', async () => {
    const old = await hasher.hash(FAKE_STRONG_PASSWORD);
    expect(await new ScryptPasswordHasher().verify(FAKE_STRONG_PASSWORD, old)).toBe(true);
  });

  it('trata acento composto e decomposto como a mesma senha', async () => {
    const hash = await hasher.hash('Ônibus#Verde7Pato');
    expect(await hasher.verify('O\u0302nibus#Verde7Pato', hash)).toBe(true);
  });

  it('hash malformado ou adulterado devolve false sem lançar', async () => {
    const good = await hasher.hash(FAKE_STRONG_PASSWORD);
    const parts = good.split('$');
    for (const bad of [
      '',
      'texto-qualquer',
      'bcrypt$1$2$3$4$5',
      [...parts.slice(0, 1), String(2 ** 30), ...parts.slice(2)].join('$'), // pede memória demais
      [...parts.slice(0, 1), '1000', ...parts.slice(2)].join('$'), // N não é potência de 2
      [...parts.slice(0, 5), 'AAAA'].join('$'), // hash curto
    ])
      expect(await hasher.verify(FAKE_STRONG_PASSWORD, bad)).toBe(false);
  });
});
