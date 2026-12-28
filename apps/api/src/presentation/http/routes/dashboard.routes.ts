import type { FastifyInstance } from 'fastify';
import type { Container } from '../../../container';
import { actorOf, requires } from '../access';
import { toCurrentUserDto, toDashboardDto } from '../mappers';

export function dashboardRoutes(app: FastifyInstance, c: Container) {
  app.get('/api/dashboard', requires('dashboard:view'), async () =>
    toDashboardDto(await c.dashboard.get.execute()),
  );
  // Liberada durante a troca de senha: a tela precisa saber quem é e o que falta.
  app.get('/api/me', requires('authenticated', { duringPasswordChange: true }), async (req) =>
    toCurrentUserDto(actorOf(req), { reportEmail: c.executions.emailReport.enabled }),
  );
}
