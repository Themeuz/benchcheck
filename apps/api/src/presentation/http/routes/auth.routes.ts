import { changePasswordInputSchema, loginInputSchema } from '@benchcheck/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Container } from '../../../container';
import { DomainError } from '../../../domain';
import { requires } from '../access';
import { toAuthSessionDto } from '../mappers';
import { LOGIN_RATE_LIMIT } from '../security';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type CookieOptions,
} from '../sessionCookie';

/** Sessão da requisição ou 401 (apagando o cookie que não vale mais). */
async function requireSession(
  c: Container,
  req: FastifyRequest,
  reply: FastifyReply,
  cookie: CookieOptions,
) {
  const active = await c.auth.resolve.execute(readSessionToken(req, cookie));
  if (!active) {
    clearSessionCookie(reply, cookie);
    throw DomainError.unauthenticated();
  }
  return active;
}

export function authRoutes(app: FastifyInstance, c: Container, cookie: CookieOptions) {
  app.post(
    '/api/auth/login',
    requires('public', { rateLimit: LOGIN_RATE_LIMIT }),
    async (req, reply) => {
      const input = loginInputSchema.parse(req.body);
      const previous = readSessionToken(req, cookie);
      const opened = await c.auth.login.execute({ ...input, userAgent: req.headers['user-agent'] });
      // Quem entra de novo no mesmo navegador não deixa a sessão anterior aberta.
      if (previous) await c.auth.logout.execute(previous);
      setSessionCookie(reply, opened.token, cookie);
      return toAuthSessionDto(opened);
    },
  );

  app.post('/api/auth/logout', requires('public'), async (req, reply) => {
    await c.auth.logout.execute(readSessionToken(req, cookie));
    clearSessionCookie(reply, cookie);
    return reply.status(204).send();
  });

  app.get('/api/auth/session', requires('public'), async (req, reply) =>
    toAuthSessionDto(await requireSession(c, req, reply, cookie)),
  );

  app.post(
    '/api/auth/password',
    requires('authenticated', { rateLimit: LOGIN_RATE_LIMIT, duringPasswordChange: true }),
    async (req, reply) => {
      const input = changePasswordInputSchema.parse(req.body);
      const { user } = await requireSession(c, req, reply, cookie);
      const opened = await c.auth.changePassword.execute({
        userId: user.id,
        ...input,
        userAgent: req.headers['user-agent'],
      });
      setSessionCookie(reply, opened.token, cookie);
      return toAuthSessionDto(opened);
    },
  );
}
