import {
  abortExecutionSchema,
  reopenExecutionSchema,
  addNoteSchema,
  completeExecutionSchema,
  duplicateExecutionSchema,
  emailReportSchema,
  type EmailReportResultDto,
  EVIDENCE_MIME_TYPES,
  listExecutionsQuerySchema,
  MAX_EVIDENCE_FILE_SIZE,
  MAX_EVIDENCE_FILE_SIZE_LABEL,
  startExecutionSchema,
  updateExecutionItemSchema,
  type SecretValueDto,
} from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../../../container';
import { actorOf, requires } from '../access';
import { routeId } from '../params';
import { EMAIL_RATE_LIMIT, SENSITIVE_RATE_LIMIT } from '../security';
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
  app.get('/api/executions', requires('executions:run'), async (req) => {
    const query = listExecutionsQuerySchema.parse(req.query);
    const list = await c.executions.list.execute(
      { ...query, deleted: query.deleted === 'true' },
      actorOf(req),
    );
    return list.map(toExecutionSummaryDto);
  });

  app.post('/api/executions', requires('executions:run'), async (req, reply) => {
    const { profileId, asset } = startExecutionSchema.parse(req.body);
    const execution = await c.executions.start.execute(profileId, asset, actorOf(req));
    return reply.status(201).send(toExecutionDto(execution));
  });

  app.post('/api/executions/:id/duplicate', requires('executions:run'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { asset } = duplicateExecutionSchema.parse(req.body);
    const execution = await c.executions.duplicate.execute(id, asset, actorOf(req));
    return reply.status(201).send(toExecutionDto(execution));
  });

  app.get('/api/executions/:id', requires('executions:run'), async (req) => {
    const { id } = idParams.parse(req.params);
    return toExecutionDto(await c.executions.get.execute(id, actorOf(req)));
  });

  app.patch('/api/executions/:id/items/:itemId', requires('executions:run'), async (req) => {
    const { id, itemId } = itemParams.parse(req.params);
    const command = updateExecutionItemSchema.parse(req.body);
    return toExecutionDto(await c.executions.updateItem.execute(id, itemId, command, actorOf(req)));
  });

  app.post('/api/executions/:id/notes', requires('executions:run'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { text, itemId } = addNoteSchema.parse(req.body);
    return reply
      .status(201)
      .send(toExecutionDto(await c.executions.addNote.execute(id, text, itemId, actorOf(req))));
  });

  app.post(
    '/api/executions/:id/items/:itemId/evidence',
    requires('executions:run', { rateLimit: SENSITIVE_RATE_LIMIT }),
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
          error: {
            code: 'VALIDATION',
            message: `A imagem deve ter no máximo ${MAX_EVIDENCE_FILE_SIZE_LABEL}.`,
          },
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
      const execution = await c.executions.addEvidence.execute(
        id,
        itemId,
        {
          fileName: safeFileName(fileName),
          contentType,
          data: req.body,
        },
        actorOf(req),
      );
      return reply.status(201).send(toExecutionDto(execution));
    },
  );

  app.delete(
    '/api/executions/:id/evidence/:evidenceId',
    requires('executions:run'),
    async (req) => {
      const { id, evidenceId } = evidenceParams.parse(req.params);
      return toExecutionDto(
        await c.executions.removeEvidence.execute(id, evidenceId, actorOf(req)),
      );
    },
  );

  app.get(
    '/api/executions/:id/evidence/:evidenceId',
    requires('executions:run'),
    async (req, reply) => {
      const { id, evidenceId } = evidenceParams.parse(req.params);
      const file = await c.executions.getEvidence.execute(id, evidenceId, actorOf(req));
      return reply
        .header('Content-Type', file.evidence.contentType)
        .header('Content-Length', file.evidence.size)
        .header('Content-Disposition', 'inline')
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'private, no-store')
        .send(file.data);
    },
  );

  app.post('/api/executions/:id/complete', requires('executions:run'), async (req) => {
    const { id } = idParams.parse(req.params);
    const options = completeExecutionSchema.parse(req.body ?? {});
    return toExecutionDto(await c.executions.complete.execute(id, options, actorOf(req)));
  });

  app.post('/api/executions/:id/abort', requires('executions:run'), async (req) => {
    const { id } = idParams.parse(req.params);
    const { reason } = abortExecutionSchema.parse(req.body);
    return toExecutionDto(await c.executions.abort.execute(id, reason, actorOf(req)));
  });

  app.get(
    '/api/executions/:id/secrets/:key',
    requires('executions:revealSecrets', { rateLimit: SENSITIVE_RATE_LIMIT }),
    async (req): Promise<SecretValueDto> => {
      const { id, key } = secretParams.parse(req.params);
      return { key, value: await c.executions.revealSecret.execute(id, key, actorOf(req)) };
    },
  );

  app.get('/api/executions/:id/report.md', requires('executions:run'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { execution, markdown } = await c.executions.report.execute(id, actorOf(req));
    const s = execution.snapshotState;
    const date = s.startedAt.toISOString().slice(0, 10);
    const filename = `${s.asset.hostname}-${date}.md`.replace(/[^\w.-]/g, '_');
    return reply
      .header('Content-Type', 'text/markdown; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(markdown);
  });

  /* Lixeira e reabertura: Técnico Pleno e Administrador. */

  app.get(
    '/api/executions/:id/report.pdf',
    requires('executions:run', { rateLimit: SENSITIVE_RATE_LIMIT }),
    async (req, reply) => {
      const { id } = idParams.parse(req.params);
      const { pdf, fileName } = await c.executions.reportPdf.execute(id, actorOf(req));
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .header('Cache-Control', 'private, no-store')
        .send(Buffer.from(pdf));
    },
  );

  app.post(
    '/api/executions/:id/report/email',
    requires('executions:run', { rateLimit: EMAIL_RATE_LIMIT }),
    async (req): Promise<EmailReportResultDto> => {
      const { id } = idParams.parse(req.params);
      const input = emailReportSchema.parse(req.body);
      return { sentTo: await c.executions.emailReport.execute(id, input, actorOf(req)) };
    },
  );

  app.delete('/api/executions/:id', requires('executions:delete'), async (req, reply) => {
    const { id } = idParams.parse(req.params);
    await c.executions.delete.execute(id, actorOf(req));
    return reply.status(204).send();
  });

  app.post('/api/executions/:id/restore', requires('executions:delete'), async (req) => {
    const { id } = idParams.parse(req.params);
    return toExecutionDto(await c.executions.restore.execute(id, actorOf(req)));
  });

  app.post('/api/executions/:id/reopen', requires('executions:reopen'), async (req) => {
    const { id } = idParams.parse(req.params);
    const { reason } = reopenExecutionSchema.parse(req.body);
    return toExecutionDto(await c.executions.reopen.execute(id, reason, actorOf(req)));
  });
}
