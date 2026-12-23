import type { ApiErrorDto } from '@benchcheck/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface SecurityOptions {
  /** Nomes aceitos no cabeçalho Host (sem porta). Barra DNS rebinding e origens estranhas. */
  allowedHosts: readonly string[];
}

export const DEFAULT_ALLOWED_HOSTS = ['localhost', '127.0.0.1', '::1'] as const;

export const defaultSecurity: SecurityOptions = {
  allowedHosts: DEFAULT_ALLOWED_HOSTS,
};

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Tira a porta de "host:porta" e de "[::1]:porta". */
export function hostnameOf(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  const value = hostHeader.trim().toLowerCase();
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    return end > 0 ? value.slice(1, end) : null;
  }
  return value.split(':')[0] || null;
}

function originHostname(origin: string): string | null {
  try {
    return new URL(origin).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return null;
  }
}

function forbidden(reply: FastifyReply, message: string) {
  const body: ApiErrorDto = { error: { code: 'FORBIDDEN', message } };
  return reply.status(403).header('cache-control', 'no-store').send(body);
}

export async function registerSecurity(app: FastifyInstance, options: SecurityOptions) {
  const allowed = new Set(options.allowedHosts.map((h) => h.toLowerCase()));

  // 1. Host e origem: só o próprio sistema fala com a API.
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const host = hostnameOf(req.headers.host);
    if (!host || !allowed.has(host)) return forbidden(reply, 'Endereço não autorizado.');

    if (UNSAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin !== undefined) {
        const originHost = originHostname(origin);
        if (!originHost || !allowed.has(originHost))
          return forbidden(reply, 'Origem não autorizada.');
      }
      if (req.headers['sec-fetch-site'] === 'cross-site')
        return forbidden(reply, 'Origem não autorizada.');
    }
  });
}
