import { existsSync } from 'node:fs';
import { EVIDENCE_MIME_TYPES, MAX_EVIDENCE_FILE_SIZE } from '@benchcheck/contracts';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Container } from '../../container';
import { registerAccessControl, requires } from './access';
import { errorHandler } from './errorHandler';
import { authRoutes } from './routes/auth.routes';
import { dashboardRoutes } from './routes/dashboard.routes';
import { executionRoutes } from './routes/executions.routes';
import { profileRoutes } from './routes/profiles.routes';
import { userRoutes } from './routes/users.routes';
import { defaultSecurity, registerSecurity, type SecurityOptions } from './security';

export interface BuildAppOptions {
  logger?: boolean;
  /** Em produção, a API também serve o frontend compilado (um único processo/porta). */
  webDistPath?: string;
  /** Hosts aceitos e limites; o padrão serve para uso local. */
  security?: Partial<SecurityOptions>;
  /** Confia no X-Forwarded-For (só atrás de proxy conhecido, como o Vercel). */
  trustProxy?: boolean;
  /** Cookie de sessão só por HTTPS (Secure e prefixo __Host-). Desligado no localhost. */
  secureCookies?: boolean;
}

export async function buildApp(
  container: Container,
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ? { level: 'info', transport: undefined } : false,
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: options.trustProxy ?? false,
  });

  app.addContentTypeParser(
    [...EVIDENCE_MIME_TYPES],
    { parseAs: 'buffer', bodyLimit: MAX_EVIDENCE_FILE_SIZE },
    (_request, body, done) => done(null, body),
  );

  app.setErrorHandler(errorHandler);
  await registerSecurity(app, { ...defaultSecurity, ...options.security });
  const cookie = { secure: options.secureCookies ?? false };
  // Antes das rotas: toda rota /api registrada depois disto precisa declarar o acesso.
  registerAccessControl(app, container, cookie);

  app.get('/api/health', requires('public'), async () => ({ status: 'ok' }));
  profileRoutes(app, container);
  executionRoutes(app, container);
  dashboardRoutes(app, container);
  authRoutes(app, container, cookie);
  userRoutes(app, container);

  if (options.webDistPath && existsSync(options.webDistPath)) {
    await app.register(fastifyStatic, { root: options.webDistPath });
    // SPA fallback: rotas do React Router retornam index.html.
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply
          .status(404)
          .send({ error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } });
      }
      return reply.sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((_req, reply) =>
      reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } }),
    );
  }

  return app;
}
