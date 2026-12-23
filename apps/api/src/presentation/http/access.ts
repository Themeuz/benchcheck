import type {
  FastifyContextConfig,
  FastifyInstance,
  FastifyRequest,
  RouteShorthandOptions,
} from 'fastify';
import type { Actor } from '../../application/auth/Actor';
import type { Container } from '../../container';
import { assertCan, DomainError, type Permission } from '../../domain';
import { readSessionToken, type CookieOptions } from './sessionCookie';

/**
 * O que a rota exige:
 * - 'public': ninguém precisa estar logado (saúde, login, logout, sessão);
 * - 'authenticated': qualquer conta logada (ou o modo local sem contas);
 * - uma permissão de domain/access: o cargo precisa tê-la.
 */
export type RouteAccess = 'public' | 'authenticated' | Permission;

export interface AccessEntry {
  method: string;
  url: string;
  access: RouteAccess;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: RouteAccess;
    /** Rota liberada enquanto a pessoa ainda precisa trocar a senha provisória. */
    duringPasswordChange?: boolean;
  }
  interface FastifyRequest {
    actor: Actor | null;
  }
  interface FastifyInstance {
    /** Todas as rotas da API com o acesso exigido (conferido nos testes). */
    accessTable: AccessEntry[];
  }
}

/** Opções da rota com o acesso exigido: `app.get(url, requires('profiles:view'), handler)`. */
export const requires = (
  access: RouteAccess,
  extra: Omit<FastifyContextConfig, 'access'> = {},
): RouteShorthandOptions => ({ config: { ...extra, access } });

export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

/** Quem está agindo na rota. Só chamar em rotas que não são 'public'. */
export function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw DomainError.unauthenticated();
  return req.actor;
}

/**
 * Toda rota /api precisa declarar `config.access`; sem isso o servidor nem sobe.
 * A checagem acontece no onRequest, antes de ler o corpo: um upload de quem não pode
 * enviar é recusado sem ser recebido.
 */
export function registerAccessControl(app: FastifyInstance, c: Container, cookie: CookieOptions) {
  const table: AccessEntry[] = [];
  app.decorate('accessTable', table);
  app.decorateRequest('actor', null);

  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith('/api/')) return;
    const methods = [route.method].flat().filter((m) => m !== 'HEAD');
    const access = route.config?.access;
    if (!access)
      throw new Error(
        `Rota sem acesso declarado em config.access: ${methods.join(',')} ${route.url}`,
      );
    for (const method of methods) table.push({ method, url: route.url, access });
  });

  app.addHook('onRequest', async (req) => {
    const { access, duringPasswordChange } = req.routeOptions.config;
    if (!access || access === 'public') return;

    const actor = await c.auth.resolveActor.execute(readSessionToken(req, cookie));
    if (!actor) throw DomainError.unauthenticated();
    if (actor.mustChangePassword && !duringPasswordChange)
      throw new DomainError('FORBIDDEN', 'Troque a senha provisória para continuar.', {
        reason: PASSWORD_CHANGE_REQUIRED,
      });
    if (access !== 'authenticated') assertCan(actor.role, access);
    req.actor = actor;
  });
}
