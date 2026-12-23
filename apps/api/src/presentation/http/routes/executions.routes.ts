import {
  abortExecutionSchema,
  addNoteSchema,
  completeExecutionSchema,
  EVIDENCE_MIME_TYPES,
  listExecutionsQuerySchema,
  MAX_EVIDENCE_FILE_SIZE,
  startExecutionSchema,
  updateExecutionItemSchema,
  type SecretValueDto,
} from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../../../container';
import { routeId } from '../params';
import { SENSITIVE_RATE_LIMIT } from '../security';
import { toExecutionDto, toExecutionSummaryDto } from '../mappers';

const idParams = z.strictObject({ id: routeId });
const itemParams = idParams.extend({ itemId: routeId });
const secretParams = idParams.extend({ key: routeId });
const evidenceParams = idParams.extend({ evidenceId: routeId });
const evidenceUploadParams = itemParams.extend({
  fileName: z.string().trim().min(1).max(255),
});

function isSupportedImage(data: Buffer, contentType: string): boolean {
  if (contentType === 'image/png')
    return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (contentType === 'image/jpeg')
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  return (
    contentType === 'image/webp' &&
    data.length >= 12 &&
    data.toString('ascii', 0, 4) === 'RIFF' &&
    data.toString('ascii', 8, 12) === 'WEBP'
  );
}

function isEvidenceMimeType(
  contentType: string,
): contentType is (typeof EVIDENCE_MIME_TYPES)[number] {
  return EVIDENCE_MIME_TYPES.some((type) => type === contentType);
}

function safeFileName(fileName: string): string {
  const leaf = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  return (
    leaf
      .replace(/\p{Cc}/gu, '')
      .trim()
      .slice(0, 255) || 'evidencia'
  );
}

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

  app.post(
    '/api/executions/:id/items/:itemId/evidence',
    { config: { rateLimit: SENSITIVE_RATE_LIMIT } },
    async (req, reply) => {
      const { id, itemId, fileName } = evidenceUploadParams.parse({
        ...(req.params as Record<string, unknown>),
        ...(req.query as Record<string, unknown>),
      });
      const contentType = req.headers['content-type']?.split(';', 1)[0]?.toLowerCase();
      if (!contentType || !isEvidenceMimeType(contentType)) {
        return reply.status(400).send({
          error: { code: 'VALIDATION', message: 'Envie uma imagem JPEG, PNG ou WebP.' },
        });
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return reply.status(400).send({
          error: { code: 'VALIDATION', message: 'O arquivo de evidência está vazio ou inválido.' },
        });
      }
      if (req.body.length > MAX_EVIDENCE_FILE_SIZE) {
        return reply.status(413).send({
          error: { code: 'VALIDATION', message: 'A imagem deve ter no máximo 10 MB.' },
        });
      }
      if (!isSupportedImage(req.body, contentType)) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION',
            message: 'O conteúdo do arquivo não corresponde ao formato informado.',
          },
        });
      }
      const execution = await c.executions.addEvidence.execute(id, itemId, {
        fileName: safeFileName(fileName),
        contentType,
        data: req.body,
      });
      return reply.status(201).send(toExecutionDto(execution));
    },
  );

  app.delete('/api/executions/:id/evidence/:evidenceId', async (req) => {
    const { id, evidenceId } = evidenceParams.parse(req.params);
    return toExecutionDto(await c.executions.removeEvidence.execute(id, evidenceId));
  });

  app.get('/api/executions/:id/evidence/:evidenceId', async (req, reply) => {
    const { id, evidenceId } = evidenceParams.parse(req.params);
    const file = await c.executions.getEvidence.execute(id, evidenceId);
    return reply
      .header('Content-Type', file.evidence.contentType)
      .header('Content-Length', file.evidence.size)
      .header('Content-Disposition', 'inline')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .send(file.data);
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

  app.get(
    '/api/executions/:id/secrets/:key',
    { config: { rateLimit: SENSITIVE_RATE_LIMIT } },
    async (req): Promise<SecretValueDto> => {
      const { id, key } = secretParams.parse(req.params);
      return { key, value: await c.executions.revealSecret.execute(id, key) };
    },
  );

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
