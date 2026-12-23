import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { PasswordHasher } from '../../application/ports';

const scrypt = (password: string, salt: Buffer, keylen: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key))),
  );

/**
 * Parâmetros do scrypt (recomendação OWASP: N=2^17, r=8, p=1 para alto custo;
 * aqui N=2^15 mantém ~50 ms por verificação numa função do Vercel).
 * Ficam gravados no próprio hash, então dá para subir o custo depois sem quebrar contas antigas.
 */
export interface ScryptParams {
  N: number;
  r: number;
  p: number;
  keyLength: number;
  saltLength: number;
}

export const DEFAULT_SCRYPT: ScryptParams = {
  N: 2 ** 15,
  r: 8,
  p: 1,
  keyLength: 64,
  saltLength: 16,
};

const PREFIX = 'scrypt';
/** Teto para parâmetros lidos do banco: um hash adulterado não pode pedir memória sem fim. */
const MAX_N = 2 ** 20;

/** Formato: scrypt$N$r$p$sal(base64)$hash(base64). */
export class ScryptPasswordHasher implements PasswordHasher {
  constructor(private readonly params: ScryptParams = DEFAULT_SCRYPT) {}

  async hash(password: string): Promise<string> {
    const { N, r, p, keyLength, saltLength } = this.params;
    const salt = randomBytes(saltLength);
    const key = await scrypt(password.normalize('NFC'), salt, keyLength, {
      N,
      r,
      p,
      maxmem: 256 * N * r,
    });
    return [PREFIX, N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== PREFIX) return false;
    const [N, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
    const salt = Buffer.from(parts[4]!, 'base64');
    const expected = Buffer.from(parts[5]!, 'base64');
    const validParams =
      Number.isInteger(N) &&
      N > 1 &&
      N <= MAX_N &&
      (N & (N - 1)) === 0 &&
      Number.isInteger(r) &&
      r >= 1 &&
      r <= 32 &&
      Number.isInteger(p) &&
      p >= 1 &&
      p <= 16 &&
      salt.length >= 8 &&
      expected.length >= 16;
    if (!validParams) return false;
    try {
      const key = await scrypt(password.normalize('NFC'), salt, expected.length, {
        N,
        r,
        p,
        maxmem: 256 * N * r,
      });
      return timingSafeEqual(key, expected);
    } catch {
      return false;
    }
  }
}
