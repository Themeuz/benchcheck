import { describe, expect, it } from 'vitest';
import { AesGcmSecretCipher } from '../../src/infrastructure/crypto/AesGcmSecretCipher';

describe('AesGcmSecretCipher', () => {
  const cipher = new AesGcmSecretCipher(AesGcmSecretCipher.generateKey());

  it('cifra e decifra (IV aleatório por valor)', () => {
    const a = cipher.encrypt('senha-super-secreta');
    const b = cipher.encrypt('senha-super-secreta');
    expect(a).not.toBe(b);
    expect(a.startsWith('enc:v1:')).toBe(true);
    expect(cipher.decrypt(a)).toBe('senha-super-secreta');
  });

  it('detecta adulteração e chave incorreta', () => {
    const env = cipher.encrypt('x');
    const other = new AesGcmSecretCipher(AesGcmSecretCipher.generateKey());
    expect(() => other.decrypt(env)).toThrow(/MASTER_KEY/);
    expect(() => cipher.decrypt('texto-puro')).toThrow(/formato/);
  });

  it('rejeita chave com tamanho errado', () => {
    expect(() => new AesGcmSecretCipher(Buffer.from('curta').toString('base64'))).toThrow(
      /32 bytes/,
    );
  });
});
