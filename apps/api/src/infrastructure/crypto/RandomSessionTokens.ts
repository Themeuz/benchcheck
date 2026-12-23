import { createHash, randomBytes } from 'node:crypto';
import type { SessionTokens } from '../../application/ports';

/** 32 bytes aleatórios em base64url: 43 caracteres. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Tokens de sessão com 256 bits do gerador do sistema operacional. O banco guarda só o
 * SHA-256: como o token é aleatório e longo, um hash rápido basta (não há o que adivinhar).
 */
export class RandomSessionTokens implements SessionTokens {
  issue(): { token: string; tokenHash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, tokenHash: sha256(token) };
  }

  hashOf(token: string): string | null {
    return TOKEN_SHAPE.test(token) ? sha256(token) : null;
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
