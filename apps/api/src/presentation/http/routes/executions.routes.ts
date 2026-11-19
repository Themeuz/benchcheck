import {
  abortExecutionSchema,
  addNoteSchema,
  completeExecutionSchema,
  listExecutionsQuerySchema,
  startExecutionSchema,
  updateExecutionItemSchema,
  type SecretValueDto,
} from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../../../container';
import { toExecutionDto, toExecutionSummaryDto } from '../mappers';

const idParams = z.object({ id: z.string().min(1) });
const itemParams = idParams.extend({ itemId: z.string().min(1) });
const secretParams = idParams.extend({ key: z.string().min(1) });

export function executionRoutes(app: FastifyInstance, c: Container) {
  app.get('/api/executions', async (req) => {
    const query = listExecutionsQuerySchema.parse(req.query);
    const list = await c.executions.list.execute(query);
    return list.map(toExecutionSummaryDto);
  });

  app.post('/api/executions', async (req, reply) => {
    const { profileId, asset } = startExecutionSchema.parse(req.body);
    const execution = await c.executions.start.execute(profileId, asset);
    return reply.status(201).send(toExecutionDto(execution));
  });

  app.get('/api/executions/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    return toExecutionDto(await c.executions.get.execute(id));
  });

  app.patch('/api/executions/:id/items/:itemId', async (req) => {
    const { id, itemId } = itemParams.parse(req.params);
    const command = updateExecutionItemSchema.parse(req.body);
    return toExecutionDto(await c.executions.updateItem.execute(id, itemId, command));
  });

  app.post('/api/executions/:id/notes', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { text, itemId } = addNoteSchema.parse(req.body);
    return reply
      .status(201)
      .send(toExecutionDto(await c.executions.addNote.execute(id, text, itemId)));
  });

  app.post('/api/executions/:id/complete', async (req) => {
    const { id } = idParams.parse(req.params);
    const options = completeExecutionSchema.parse(req.body ?? {});
    return toExecutionDto(await c.executions.complete.execute(id, options));
  });

  app.post('/api/executions/:id/abort', async (req) => {
    const { id } = idParams.parse(req.params);
    const { reason } = abortExecutionSchema.parse(req.body);
    return toExecutionDto(await c.executions.abort.execute(id, reason));
  });

  app.get('/api/executions/:id/secrets/:key', async (req): Promise<SecretValueDto> => {
    const { id, key } = secretParams.parse(req.params);
    return { key, value: await c.executions.revealSecret.execute(id, key) };
  });

  app.get('/api/executions/:id/report.md', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { execution, markdown } = await c.executions.report.execute(id);
    const s = execution.snapshotState;
    const date = s.startedAt.toISOString().slice(0, 10);
    const filename = `${s.asset.hostname}-${date}.md`.replace(/[^\w.-]/g, '_');
    return reply
      .header('Content-Type', 'text/markdown; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(markdown);
  });
}
