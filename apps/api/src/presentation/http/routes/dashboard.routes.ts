import type { FastifyInstance } from 'fastify';
import type { Container } from '../../../container';
import { toCurrentUserDto, toDashboardDto } from '../mappers';

export function dashboardRoutes(app: FastifyInstance, c: Container) {
  app.get('/api/dashboard', async () => toDashboardDto(await c.dashboard.get.execute()));
  app.get('/api/me', async () => toCurrentUserDto(c.session.currentUser.execute()));
}
