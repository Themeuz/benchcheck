import type { ApiErrorDto } from '@benchcheck/contracts';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { DomainError } from '../../domain';

const STATUS: Record<DomainError['code'], number> = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RULE_VIOLATION: 422,
  FORBIDDEN: 403,
  UNAUTHENTICATED: 401,
};

/** Traduz erros de domínio/validação para respostas HTTP padronizadas. */
export function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (error instanceof DomainError) {
    const body: ApiErrorDto = {
      error: { code: error.code, message: error.message, details: error.details },
    };
    return reply.status(STATUS[error.code]).send(body);
  }

  if (error instanceof ZodError) {
    const issues = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    const body: ApiErrorDto = {
      error: {
        code: 'VALIDATION',
        message: issues[0]?.message ?? 'Dados inválidos.',
        details: { issues },
      },
    };
    return reply.status(400).send(body);
  }

  const status = (error as FastifyError).statusCode;
  if (status === 429) {
    const body: ApiErrorDto = { error: { code: 'RATE_LIMITED', message: error.message } };
    return reply.status(429).send(body);
  }
  if (status && status < 500) {
    const body: ApiErrorDto = { error: { code: 'VALIDATION', message: error.message } };
    return reply.status(status).send(body);
  }

  request.log.error(error);
  const body: ApiErrorDto = { error: { code: 'INTERNAL', message: 'Erro interno inesperado.' } };
  return reply.status(500).send(body);
}
