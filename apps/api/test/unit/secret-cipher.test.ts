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

  describe('troca de chave', () => {
    const oldKey = AesGcmSecretCipher.generateKey();
    const newKey = AesGcmSecretCipher.generateKey();
    const before = new AesGcmSecretCipher(oldKey).encrypt('segredo');

    it('a chave anterior só decifra: valor antigo abre e é marcado para recifrar', () => {
      const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
      expect(rotating.decryptWithInfo(before)).toEqual({ plain: 'segredo', usedCurrentKey: false });
      expect(rotating.decrypt(before)).toBe('segredo');
    });

    it('tudo que é cifrado usa a chave atual, nunca a anterior', () => {
      const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
      const fresh = rotating.encrypt('novo');
      expect(rotating.decryptWithInfo(fresh).usedCurrentKey).toBe(true);
      expect(() => new AesGcmSecretCipher(oldKey).decrypt(fresh)).toThrow(/MASTER_KEY/);
      expect(new AesGcmSecretCipher(newKey).decrypt(fresh)).toBe('novo');
    });

    it('sem a chave anterior, o valor antigo deixa de abrir; chave anterior inválida é recusada', () => {
      expect(() => new AesGcmSecretCipher(newKey).decrypt(before)).toThrow(/MASTER_KEY/);
      expect(() => new AesGcmSecretCipher(newKey, ['curta'])).toThrow(/MASTER_KEY_PREVIOUS/);
    });
  });
});
