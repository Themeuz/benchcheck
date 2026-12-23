import {
  createUserSchema,
  listAuditQuerySchema,
  updateUserSchema,
  type UserWithTemporaryPasswordDto,
} from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AccountWithTemporaryPassword } from '../../../application/users/UserAdminUseCases';
import type { Container } from '../../../container';
import { actorOf, requires } from '../access';
import { toAuditEntryDto, toUserDto } from '../mappers';
import { routeId } from '../params';
import { SENSITIVE_RATE_LIMIT } from '../security';

const idParams = z.strictObject({ id: routeId });
const activeBody = z.strictObject({ active: z.boolean() });

/** A senha provisória sai só nesta resposta (no-store); nunca vai para log nem auditoria. */
const withTemporaryPassword = (r: AccountWithTemporaryPassword): UserWithTemporaryPasswordDto => ({
  user: toUserDto(r.user),
  temporaryPassword: r.temporaryPassword,
});

/** Contas e auditoria: só o Administrador. */
export function userRoutes(app: FastifyInstance, c: Container) {
  const manage = requires('users:manage');
  const sensitive = requires('users:manage', { rateLimit: SENSITIVE_RATE_LIMIT });

  app.get('/api/users', manage, async (req) =>
    (await c.users.list.execute(actorOf(req))).map(toUserDto),
  );

  app.post('/api/users', sensitive, async (req, reply) => {
    const input = createUserSchema.parse(req.body);
    const created = await c.users.create.execute(input, actorOf(req));
    return reply.status(201).send(withTemporaryPassword(created));
  });

  app.patch('/api/users/:id', manage, async (req) => {
    const { id } = idParams.parse(req.params);
    const changes = updateUserSchema.parse(req.body);
    return toUserDto(await c.users.update.execute(id, changes, actorOf(req)));
  });

  app.post('/api/users/:id/active', manage, async (req) => {
    const { id } = idParams.parse(req.params);
    const { active } = activeBody.parse(req.body);
    return toUserDto(await c.users.setActive.execute(id, active, actorOf(req)));
  });

  app.post('/api/users/:id/reset-password', sensitive, async (req) => {
    const { id } = idParams.parse(req.params);
    return withTemporaryPassword(await c.users.resetPassword.execute(id, actorOf(req)));
  });

  app.post('/api/users/:id/revoke-sessions', manage, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    await c.users.revokeSessions.execute(id, actorOf(req));
    return reply.status(204).send();
  });

  app.get('/api/audit', requires('audit:view'), async (req) => {
    const query = listAuditQuerySchema.parse(req.query);
    return (await c.audit.list.execute(query, actorOf(req))).map(toAuditEntryDto);
  });
}
