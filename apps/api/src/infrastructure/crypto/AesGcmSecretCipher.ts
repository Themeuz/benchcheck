import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface SecretCipher {
  encrypt(plain: string): string;
  decrypt(envelope: string): string;
}

const PREFIX = 'enc:v1';

/**
 * AES-256-GCM. Envelope: `enc:v1:<iv>:<tag>:<ciphertext>` (base64).
 * IV aleatório de 12 bytes por valor; a tag GCM garante integridade.
 */
export class AesGcmSecretCipher implements SecretCipher {
  private readonly key: Buffer;

  constructor(masterKeyBase64: string) {
    const key = Buffer.from(masterKeyBase64, 'base64');
    if (key.length !== 32) {
      throw new Error('MASTER_KEY inválida: esperado 32 bytes em base64. Rode `pnpm setup:key`.');
    }
    this.key = key;
  }

  static generateKey(): string {
    return randomBytes(32).toString('base64');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [
      PREFIX,
      iv.toString('base64'),
      tag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  decrypt(envelope: string): string {
    const parts = envelope.split(':');
    if (parts.length !== 5 || `${parts[0]}:${parts[1]}` !== PREFIX) {
      throw new Error('Valor secreto em formato desconhecido.');
    }
    const [, , iv, tag, data] = parts as [string, string, string, string, string];
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    try {
      return Buffer.concat([
        decipher.update(Buffer.from(data, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new Error(
        'Não foi possível decifrar um segredo: a MASTER_KEY mudou ou o dado foi corrompido.',
      );
    }
  }
}
