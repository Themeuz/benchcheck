export type DomainErrorCode =
  'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'RULE_VIOLATION' | 'FORBIDDEN' | 'UNAUTHENTICATED';

export interface ValidationIssue {
  path: string;
  message: string;
}

/**
 * Erro de negócio. A camada de apresentação traduz o `code` para o status HTTP.
 */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static validation(issues: ValidationIssue[]): DomainError {
    const first = issues[0];
    const summary = first
      ? `${first.message}${issues.length > 1 ? ` (+${issues.length - 1})` : ''}`
      : 'Dados inválidos.';
    return new DomainError('VALIDATION', summary, { issues });
  }

  static notFound(entity: string, id: string): DomainError {
    return new DomainError('NOT_FOUND', `${entity} não encontrado(a): ${id}`);
  }

  static rule(message: string, details?: unknown): DomainError {
    return new DomainError('RULE_VIOLATION', message, details);
  }

  static conflict(message: string): DomainError {
    return new DomainError('CONFLICT', message);
  }

  /** Sem sessão válida, ou login recusado. A mensagem nunca diz se o e-mail existe. */
  static unauthenticated(message = 'Entre com seu e-mail e senha para continuar.'): DomainError {
    return new DomainError('UNAUTHENTICATED', message);
  }

  static forbidden(message = 'Seu cargo não permite esta ação.'): DomainError {
    return new DomainError('FORBIDDEN', message);
  }
}
