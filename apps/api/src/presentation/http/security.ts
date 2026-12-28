import type { ApiErrorDto } from '@benchcheck/contracts';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface SecurityOptions {
  /** Nomes aceitos no cabeçalho Host (sem porta). Barra DNS rebinding e origens estranhas. */
  allowedHosts: readonly string[];
  /** Limite geral por IP na janela. */
  rateLimitMax: number;
  rateLimitWindowMs: number;
}

export const DEFAULT_ALLOWED_HOSTS = ['localhost', '127.0.0.1', '::1'] as const;

export const defaultSecurity: SecurityOptions = {
  allowedHosts: DEFAULT_ALLOWED_HOSTS,
  rateLimitMax: 600,
  rateLimitWindowMs: 60_000,
};

/** Limite extra para rotas que revelam segredos, importam arquivos ou recebem upload. */
export const SENSITIVE_RATE_LIMIT = { max: 30, timeWindow: 60_000 } as const;

/** Envio de relatório por e-mail: poucos por minuto, para nunca virar disparo em massa. */
export const EMAIL_RATE_LIMIT = { max: 5, timeWindow: 60_000 } as const;

/** Login e troca de senha por IP. O bloqueio por conta (5 erros, 15 min) fica no banco. */
export const LOGIN_RATE_LIMIT = { max: 10, timeWindow: 60_000 } as const;

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSP do frontend servido em produção. Scripts só do próprio site (sem inline);
 * estilos inline liberados porque o React usa o atributo style em gráficos e barras.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Também vão para o site estático no Vercel (ver infrastructure/deploy/vercelOutput.ts). */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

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

  // 2. Cabeçalhos de segurança em toda resposta; a API nunca vai para cache.
  app.addHook('onSend', async (req, reply, payload) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) reply.header(name, value);
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    return payload;
  });

  // 3. Limite de requisições por IP (o IP real vem do proxy só com TRUST_PROXY=true).
  await app.register(rateLimit, {
    global: true,
    max: options.rateLimitMax,
    timeWindow: options.rateLimitWindowMs,
    errorResponseBuilder: (_req, ctx) =>
      Object.assign(new Error('Muitas requisições. Aguarde um pouco e tente de novo.'), {
        statusCode: ctx.statusCode,
        retryAfterSeconds: Math.ceil(ctx.ttl / 1000),
      }),
  });
}
