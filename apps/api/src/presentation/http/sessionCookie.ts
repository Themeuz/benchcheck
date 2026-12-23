import type { FastifyReply, FastifyRequest } from 'fastify';
import { SESSION_MAX_AGE_MS } from '../../domain';

export interface CookieOptions {
  /** Só HTTPS (produção no Vercel). No localhost por HTTP fica desligado. */
  secure: boolean;
}

/**
 * Com HTTPS, o prefixo __Host- obriga o navegador a aceitar o cookie só do próprio site,
 * com Secure e Path=/, sem Domain: nenhum subdomínio consegue gravar ou trocar a sessão.
 */
export const sessionCookieName = (o: CookieOptions) =>
  o.secure ? '__Host-bc_session' : 'bc_session';

export function readSessionToken(req: FastifyRequest, o: CookieOptions): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const name = sessionCookieName(o);
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim() || undefined;
  }
  return undefined;
}

function serialize(o: CookieOptions, value: string, maxAgeSeconds: number): string {
  return [
    `${sessionCookieName(o)}=${value}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(o.secure ? ['Secure'] : []),
  ].join('; ');
}

/** O token é base64url: não precisa de escape. */
export function setSessionCookie(reply: FastifyReply, token: string, o: CookieOptions): void {
  reply.header('set-cookie', serialize(o, token, Math.floor(SESSION_MAX_AGE_MS / 1000)));
}

export function clearSessionCookie(reply: FastifyReply, o: CookieOptions): void {
  reply.header('set-cookie', serialize(o, '', 0));
}
