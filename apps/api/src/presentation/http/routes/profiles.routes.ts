import { profileDocumentSchema, type SecretValueDto } from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../../../container';
import { requires } from '../access';
import { routeId } from '../params';
import { SENSITIVE_RATE_LIMIT } from '../security';
import { toProfileDto, toProfileSummaryDto } from '../mappers';

const idParams = z.strictObject({ id: routeId });
const secretParams = idParams.extend({ key: routeId });
const listQuery = z.strictObject({ includeArchived: z.enum(['true', 'false']).optional() });
const archiveBody = z.strictObject({ archived: z.boolean() });

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'perfil';

export function profileRoutes(app: FastifyInstance, c: Container) {
  app.get('/api/profiles', requires('profiles:view'), async (req) => {
    const { includeArchived } = listQuery.parse(req.query);
    const profiles = await c.profiles.list.execute(includeArchived === 'true');
    return profiles.map(toProfileSummaryDto);
  });

  app.post('/api/profiles', requires('profiles:manage'), async (req, reply) => {
    const doc = profileDocumentSchema.parse(req.body);
    const profile = await c.profiles.create.execute(doc);
    return reply.status(201).send(toProfileDto(profile));
  });

  app.get('/api/profiles/:id', requires('profiles:view'), async (req) => {
    const { id } = idParams.parse(req.params);
    return toProfileDto(await c.profiles.get.execute(id));
  });

  app.put('/api/profiles/:id', requires('profiles:manage'), async (req) => {
    const { id } = idParams.parse(req.params);
    const doc = profileDocumentSchema.parse(req.body);
    return toProfileDto(await c.profiles.update.execute(id, doc));
  });

  app.delete('/api/profiles/:id', requires('profiles:manage'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    await c.profiles.delete.execute(id);
    return reply.status(204).send();
  });

  app.post('/api/profiles/:id/publish', requires('profiles:manage'), async (req) => {
    const { id } = idParams.parse(req.params);
    return toProfileDto(await c.profiles.publish.execute(id));
  });

  app.post('/api/profiles/:id/duplicate', requires('profiles:manage'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    return reply.status(201).send(toProfileDto(await c.profiles.duplicate.execute(id)));
  });

  app.post('/api/profiles/:id/archive', requires('profiles:manage'), async (req) => {
    const { id } = idParams.parse(req.params);
    const { archived } = archiveBody.parse(req.body);
    return toProfileDto(await c.profiles.setArchived.execute(id, archived));
  });

  app.get(
    '/api/profiles/:id/secrets/:key',
    requires('profiles:revealSecrets', { rateLimit: SENSITIVE_RATE_LIMIT }),
    async (req): Promise<SecretValueDto> => {
      const { id, key } = secretParams.parse(req.params);
      return { key, value: await c.profiles.revealSecret.execute(id, key) };
    },
  );

  app.get('/api/profiles/:id/export', requires('profiles:manage'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const content = await c.profiles.export.execute(id);
    return reply
      .header('Content-Type', 'application/yaml; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${slug(content.name)}.benchcheck.yaml"`)
      .send(c.yaml.serialize(content));
  });

  app.post(
    '/api/profiles/import',
    requires('profiles:manage', { rateLimit: SENSITIVE_RATE_LIMIT }),
    async (req, reply) => {
      const { yaml } = z.strictObject({ yaml: z.string().min(1).max(1_000_000) }).parse(req.body);
      const doc = profileDocumentSchema.parse(c.yaml.parse(yaml));
      const profile = await c.profiles.create.execute(doc);
      return reply.status(201).send(toProfileDto(profile));
    },
  );
}
