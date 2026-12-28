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
  private readonly previousKeys: readonly Buffer[];

  /**
   * `previousKeys` só decifram: servem enquanto uma troca de chave está em andamento. Tudo que é
   * cifrado usa sempre a chave atual.
   */
  constructor(masterKeyBase64: string, previousKeysBase64: readonly string[] = []) {
    this.key = parseKey(masterKeyBase64, 'MASTER_KEY');
    this.previousKeys = previousKeysBase64.map((k) => parseKey(k, 'MASTER_KEY_PREVIOUS'));
  }

  /** Cifra da configuração: chave atual mais as anteriores (só enquanto há troca em andamento). */
  static fromConfig(config: {
    masterKey: string;
    masterKeyPrevious: readonly string[];
  }): AesGcmSecretCipher {
    return new AesGcmSecretCipher(config.masterKey, config.masterKeyPrevious);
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
    return this.decryptWithInfo(envelope).plain;
  }

  /** Decifra e diz se foi com a chave atual; `false` quer dizer que o valor ainda precisa ser recifrado. */
  decryptWithInfo(envelope: string): { plain: string; usedCurrentKey: boolean } {
    const parts = envelope.split(':');
    if (parts.length !== 5 || `${parts[0]}:${parts[1]}` !== PREFIX) {
      throw new Error('Valor secreto em formato desconhecido.');
    }
    const [, , iv, tag, data] = parts as [string, string, string, string, string];
    const keys = [this.key, ...this.previousKeys];
    for (const [index, key] of keys.entries()) {
      const plain = tryDecrypt(key, iv, tag, data);
      if (plain !== null) return { plain, usedCurrentKey: index === 0 };
    }
    throw new Error(
      'Não foi possível decifrar um segredo: a MASTER_KEY mudou ou o dado foi corrompido.',
    );
  }
}

function parseKey(base64: string, name: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) {
    throw new Error(`${name} inválida: esperado 32 bytes em base64. Rode \`pnpm setup:key\`.`);
  }
  return key;
}

function tryDecrypt(key: Buffer, iv: string, tag: string, data: string): string | null {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  try {
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    return null;
  }
}
